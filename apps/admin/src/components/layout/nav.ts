import {
  Activity,
  Bot,
  Flag,
  LayoutDashboard,
  ListOrdered,
  MessageSquareWarning,
  ScrollText,
  Search,
  Server,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type AdminNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export const ADMIN_NAV: AdminNavItem[] = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/users', label: 'Users', icon: Users },
  { href: '/investigations', label: 'Investigations', icon: Search },
  { href: '/ai-usage', label: 'AI Usage', icon: Bot },
  { href: '/providers', label: 'Providers', icon: Server },
  { href: '/queues', label: 'Queues', icon: ListOrdered },
  { href: '/analytics', label: 'Analytics', icon: Activity },
  { href: '/logs', label: 'Logs', icon: ScrollText },
  { href: '/feedback', label: 'Feedback', icon: MessageSquareWarning },
  { href: '/feature-flags', label: 'Feature Flags', icon: Flag },
  { href: '/settings', label: 'System Settings', icon: Settings },
];

export function isNavActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
