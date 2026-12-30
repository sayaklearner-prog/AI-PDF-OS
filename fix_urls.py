import os
import re

directory = '/Users/mackbookpro/.gemini/antigravity/scratch/pdf-os/frontend/src'
pattern_quote = r"'http://localhost:3001([^']*)'"
pattern_backtick = r"`http://localhost:3001([^`]*)`"
replacement = r"`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}\1`"

for root, dirs, files in os.walk(directory):
    for file in files:
        if file.endswith('.tsx') or file.endswith('.ts'):
            filepath = os.path.join(root, file)
            with open(filepath, 'r') as f:
                content = f.read()
            
            new_content = re.sub(pattern_quote, replacement, content)
            new_content = re.sub(pattern_backtick, replacement, new_content)
            
            if new_content != content:
                with open(filepath, 'w') as f:
                    f.write(new_content)
                print(f"Updated {filepath}")
