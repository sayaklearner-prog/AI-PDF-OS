import type { Metadata } from "next";
import "./globals.css";
import { ToastContainer } from "../components/UI/Toast";
import PendoInitializer from "../components/PendoInitializer";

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
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
(function(apiKey){
    (function(p,e,n,d,o){var v,w,x,y,z;o=p[d]=p[d]||{};o._q=o._q||[];
    v=['initialize','identify','updateOptions','pageLoad','track','trackAgent'];for(w=0,x=v.length;w<x;++w)(function(m){
    o[m]=o[m]||function(){o._q[m===v[0]?'unshift':'push']([m].concat([].slice.call(arguments,0)));};})(v[w]);
    y=e.createElement(n);y.async=!0;y.src='https://cdn.pendo.io/agent/static/'+apiKey+'/pendo.js';
    z=e.getElementsByTagName(n)[0];z.parentNode.insertBefore(y,z);})(window,document,'script','pendo');
})('f0decd5f-f94e-4179-ae5c-09a38e0eaac6');
`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <PendoInitializer />
        {children}
        <ToastContainer />
      </body>
    </html>
  );
}
