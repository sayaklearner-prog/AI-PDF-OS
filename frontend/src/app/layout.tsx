import type { Metadata } from "next";
import "./globals.css";
import { ToastContainer } from "../components/UI/Toast";

export const metadata: Metadata = {
  title: "PDF OS — AI Document Intelligence & PDF-to-QR Platform",
  description:
    "Edit, analyze, sign, compress, merge, and convert any PDF into a secure, trackable dynamic QR code in seconds.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased dark" suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        {children}
        <ToastContainer />
      </body>
    </html>
  );
}
