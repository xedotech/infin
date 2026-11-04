import "./globals.css";
export const metadata = { title: "Infin by Ymir Labs", description: "Free playground for Crouton Alpha with a browser Lab and Creator mode." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
