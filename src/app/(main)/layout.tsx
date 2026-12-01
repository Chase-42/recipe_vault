export default function MainLayout({ children }: { children: React.ReactNode }) {
  return <main className="flex-1 min-h-0 overflow-y-auto">{children}</main>;
}
