export const metadata = { title: "Grassroot Academy: Study Coach" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body suppressHydrationWarning style={{ margin: 0, background: "#f4f8f5" }}>{children}</body>
    </html>
  );
}
