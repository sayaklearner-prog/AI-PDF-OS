import { Injectable, Logger } from '@nestjs/common';
import { ILlmProvider, LlmQueryOptions } from './llm-provider.interface';
import { extractAndParseJson } from './json-utils';

@Injectable()
export class FeatherlessProvider implements ILlmProvider {
  private readonly logger = new Logger(FeatherlessProvider.name);
  private readonly baseUrl = 'https://api.featherless.ai/v1';

  get apiKey(): string {
    return process.env.FEATHERLESS_API_KEY?.trim() || '';
  }

  getProviderName(): string {
    return 'Featherless API';
  }

  async generateText(prompt: string, options?: LlmQueryOptions): Promise<string> {
    return this.callApi(prompt, options);
  }

  async generateJson<T>(prompt: string, options?: LlmQueryOptions): Promise<T> {
    const responseText = await this.callApi(
      `${prompt}\n\nRespond ONLY with a valid JSON object. Do not include markdown fences or commentary.`,
      { ...options, responseFormat: 'json_object' },
    );
    try {
      return extractAndParseJson<T>(responseText);
    } catch (error) {
      this.logger.error('Failed to parse JSON response from Featherless API', error);
      throw new Error('Invalid JSON format returned from Featherless API');
    }
  }

  private async callApi(prompt: string, options?: LlmQueryOptions): Promise<string> {
    if (!this.apiKey) {
      throw new Error('FEATHERLESS_API_KEY is not configured.');
    }

    const payload = {
      model: process.env.FEATHERLESS_MODEL || 'meta-llama/Meta-Llama-3.1-8B-Instruct',
      messages: [
        { role: 'system', content: 'You are a highly intelligent legal contract analysis AI. Always follow the requested output format precisely.' },
        { role: 'user', content: prompt },
      ],
      temperature: options?.temperature ?? 0.2,
      max_tokens: options?.maxTokens ?? 2048,
      ...(options?.responseFormat === 'json_object' ? { response_format: { type: 'json_object' } } : {}),
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorData = await response.text();
        this.logger.error(`Featherless API request failed: ${response.status} - ${errorData}`);
        throw new Error(`Featherless API Error (${response.status}): ${response.statusText}`);
      }

      const data = await response.json();
      return data.choices[0].message.content;
    } finally {
      clearTimeout(timer);
    }
  }
}
