'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Clock,
  LineChart,
  BarChart2,
  Activity,
  FileText,
  CreditCard,
  Settings,
  ShieldCheck,
  LifeBuoy,
  TrendingUp,
  LogOut,
  ChevronRight,
  Search,
  Menu,
  X,
  PanelLeftClose,
  PanelLeft,
  Terminal,
  UserCog,
  Globe,
  BarChart3,
  MessageSquare,
  PlusCircle,
  Star,
  Bell,
} from 'lucide-react';
import styles from './Sidebar.module.css';
import { useAppViewModel } from '../../viewmodels/AppContext';
import { api } from '../../services/api';
import { API_ENDPOINTS, STAFF_MODULE_DEFS } from '../../../core/constants';

interface SidebarProps {
  isAdmin?: boolean;
  staffPermissions?: { module: string; permission: string; granted: boolean }[];
}

interface MenuItem {
  name: string;
  path?: string;
  icon?: React.ComponentType<{ size?: number }>;
  isGroup?: boolean;
  badge?: number;
  subItems?: { name: string; path: string; badge?: number }[];
}

interface MenuGroup {
  label: string;
  items: MenuItem[];
}

const adminGroups: MenuGroup[] = [
  {
    label: 'Main Menu',
    items: [
      { name: 'Dashboard', path: '/admin', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Management',
    items: [
      { name: 'Clients', path: '/admin/clients', icon: Users, badge: 12 },
      { name: 'Expiring Plans', path: '/admin/expiring-clients', icon: Clock },
      { name: 'KYC Requests', path: '/admin/kyc-requests', icon: ShieldCheck },
      { name: 'Subscription Plans', path: '/admin/plans', icon: CreditCard },
      { name: 'Enquiries', path: '/admin/enquiries', icon: MessageSquare },
      { name: 'Testimonials', path: '/admin/testimonials', icon: Star },
      { name: 'Notifications', path: '/admin/notifications', icon: Bell },
    ],
  },
  {
    label: 'Trade',
    items: [
      { name: 'Market watch', path: '/admin/market-watch', icon: LineChart },
      { name: 'Pre-Open', path: '/admin/scanner', icon: Search },
      { name: 'Strategies', path: '/admin/strategies', icon: TrendingUp },
    ],
  },
  {
    label: 'Reports',
    items: [
      { name: 'Strategy Report', path: '/admin/reports/strategy', icon: FileText },
      { name: 'Client Report', path: '/admin/reports/client', icon: FileText },
    ],
  },
  {
    label: 'Transactions',
    items: [
      { name: 'Plan Txns', path: '/admin/payments/subscriptions', icon: CreditCard },
      { name: 'Trade Txns', path: '/admin/payments/trades', icon: Activity },
      { name: 'Trades', path: '/admin/payments/group-trades', icon: BarChart2 },
      { name: 'Trade Summary', path: '/admin/payments/trade-summary', icon: BarChart3 },
    ],
  },
  {
    label: 'Settings',
    items: [
      { name: 'Staff', path: '/admin/staff', icon: UserCog },
      { name: 'Software Setting', path: '/admin/settings', icon: Settings },
      { name: 'Website Setting', path: '/admin/settings/website', icon: Globe },
      { name: 'App Logs', path: '/admin/audit-logs', icon: ShieldCheck },
      { name: 'Support', path: '/admin/support', icon: LifeBuoy, badge: 3 },
    ],
  },
];

const userGroups: MenuGroup[] = [
  {
    label: 'Main Menu',
    items: [
      { name: 'Dashboard', path: '/clients', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Trading',
    items: [
      { name: 'Performance', path: '/clients/performance', icon: Activity },
    ],
  },
  {
    label: 'Strategy',
    items: [
      { name: 'Strategy', path: '/clients/strategy', icon: TrendingUp },
      { name: 'Add Strategy', path: '/clients/strategy/add', icon: PlusCircle },
    ],
  },
  {
    label: 'Account',
    items: [
      { name: 'Subscription Plans', path: '/clients/subscription', icon: CreditCard },
      { name: 'Payment History', path: '/clients/payments', icon: Activity },
      { name: 'Support', path: '/clients/support', icon: LifeBuoy, badge: 1 },
    ],
  },
];

interface SidebarItemProps {
  item: MenuItem;
  pathname: string;
  isOpen: boolean;
  onToggle: () => void;
  onNavigate: () => void;
  searchQuery: string;
}

const isPathActive = (itemPath: string | undefined, currentPath: string) => {
  if (!itemPath) return false;
  // If it's a base reports path /staff/reports or /admin/reports, only highlight if pathname is exactly that,
  // to prevent it from highlighting both child items and the parent tab at the same time if they are links.
  if (itemPath.endsWith('/reports') || itemPath.endsWith('/payments')) {
    return currentPath === itemPath;
  }
  // /clients/strategy is a parent of /clients/strategy/add — only match exactly
  if (itemPath === '/clients/strategy') {
    return currentPath === '/clients/strategy';
  }
  // /admin/settings is a parent of /admin/settings/website — only match exactly
  if (itemPath === '/admin/settings') {
    return currentPath === '/admin/settings';
  }
  return currentPath === itemPath || (
    itemPath !== '/' &&
    itemPath !== '/admin' &&
    itemPath !== '/clients' &&
    itemPath !== '/staff' &&
    currentPath.startsWith(`${itemPath}/`) &&
    !currentPath.includes('/reports/') &&
    !currentPath.includes('/payments/')
  );
};

const SidebarMenuItem: React.FC<SidebarItemProps> = ({ item, pathname, isOpen, onToggle, onNavigate, searchQuery }) => {
  const IconComponent = item.icon;

  const impersonateId = typeof window !== 'undefined'
    ? (new URLSearchParams(window.location.search).get('impersonate') || sessionStorage.getItem('growffiy_impersonate_id'))
    : null;

  const getTargetHref = (path: string) => {
    if (impersonateId && path.startsWith('/clients')) {
      return `${path}${path.includes('?') ? '&' : '?'}impersonate=${impersonateId}`;
    }
    return path;
  };

  if (item.isGroup) {
    const hasActiveSub = item.subItems?.some((sub) => isPathActive(sub.path, pathname));
    const matchesSearch = searchQuery === '' ||
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.subItems?.some((sub) => sub.name.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return null;

    return (
      <div className={styles.itemWrapper}>
        <button
          onClick={onToggle}
          className={`${styles.menuItem} ${hasActiveSub ? styles.menuItemActive : ''}`}
        >
          {IconComponent && (
            <span className={styles.menuIcon}>
              <IconComponent size={18} />
            </span>
          )}
          <span className={styles.menuLabel}>{item.name}</span>
          <ChevronRight size={14} className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`} />
        </button>
        <div
          className={styles.subItems}
          style={{
            maxHeight: isOpen ? (item.subItems?.length || 0) * 40 : 0,
            opacity: isOpen ? 1 : 0,
          }}
        >
          {item.subItems?.map((sub) => {
            const isSubActive = isPathActive(sub.path, pathname);
            const matchesSub = searchQuery === '' ||
              sub.name.toLowerCase().includes(searchQuery.toLowerCase());
            if (!matchesSub) return null;

            return (
              <Link
                key={sub.name}
                href={getTargetHref(sub.path)}
                onClick={onNavigate}
                className={`${styles.subItem} ${isSubActive ? styles.subItemActive : ''}`}
              >
                <span className={styles.subItemDot} />
                <span style={{ flex: 1 }}>{sub.name}</span>
                {sub.badge && sub.badge > 0 ? (
                  <span className={styles.badge}>{sub.badge}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  if (!IconComponent) return null;

  const isActive = isPathActive(item.path, pathname);
  const matches = searchQuery === '' || item.name.toLowerCase().includes(searchQuery.toLowerCase());
  if (!matches) return null;

  return (
    <div className={styles.itemWrapper}>
      <Link
        href={getTargetHref(item.path!)}
        onClick={onNavigate}
        className={`${styles.menuItem} ${isActive ? styles.menuItemActive : ''}`}
      >
        <span className={styles.menuIcon}>
          <IconComponent size={18} />
        </span>
        <span className={styles.menuLabel}>{item.name}</span>
        {item.badge && item.badge > 0 ? (
          <span className={styles.badge}>{item.badge}</span>
        ) : null}
      </Link>
    </div>
  );
};

const SidebarGroup: React.FC<{
  group: MenuGroup;
  pathname: string;
  openGroups: Record<string, boolean>;
  onToggleGroup: (name: string) => void;
  onNavigate: () => void;
  searchQuery: string;
}> = ({ group, pathname, openGroups, onToggleGroup, onNavigate, searchQuery }) => {
  const hasVisibleItems = group.items.some((item) => {
    if (searchQuery === '') return true;
    if (item.name.toLowerCase().includes(searchQuery.toLowerCase())) return true;
    if (item.subItems?.some((sub) => sub.name.toLowerCase().includes(searchQuery.toLowerCase()))) return true;
    return false;
  });

  if (!hasVisibleItems) return null;

  return (
    <div>
      <div className={styles.groupLabel}>{group.label}</div>
      {group.items.map((item) => (
        <SidebarMenuItem
          key={item.name}
          item={item}
          pathname={pathname}
          isOpen={!!openGroups[item.name]}
          onToggle={() => onToggleGroup(item.name)}
          onNavigate={onNavigate}
          searchQuery={searchQuery}
        />
      ))}
    </div>
  );
};

const getModuleIcon = (iconName: string): React.ComponentType<{ size?: number }> => {
  const iconMap: Record<string, React.ComponentType<{ size?: number }>> = {
    Users, Search, CreditCard, TrendingUp, Activity, FileText, BarChart3, LifeBuoy, LineChart,
  };
  return iconMap[iconName] || FileText;
};

const MODULE_PATHS: Record<string, string> = {
  clients: '/staff/clients',
  preopen: '/staff/preopen',
  plans: '/staff/plans',
  marketWatch: '/staff/market-watch',
  strategies: '/staff/strategies',
  reports: '/staff/reports',
  trades: '/staff/trades',
  staff: '/staff/staff',
  support: '/staff/support',
};

const staffGroups = (permissions: { module: string; permission: string; granted: boolean }[]): MenuGroup[] => {
  const grantedModules = new Set(permissions.filter((p) => p.granted).map((p) => p.module));

  const mainMenu: MenuItem[] = [];
  const reportsMenu: MenuItem[] = [];
  const transactionsMenu: MenuItem[] = [];
  const settingsMenu: MenuItem[] = [];

  STAFF_MODULE_DEFS.forEach((def) => {
    // 1. Reports Group
    if (def.key === 'reports') {
      const hasStrategyView = permissions.some(p => p.module === 'reports' && p.permission === 'strategyView' && p.granted);
      const hasClientView = permissions.some(p => p.module === 'reports' && p.permission === 'clientView' && p.granted);
      
      if (hasStrategyView) {
        reportsMenu.push({ name: 'Strategy Report', path: '/staff/reports/strategy', icon: getModuleIcon(def.icon) });
      }
      if (hasClientView) {
        reportsMenu.push({ name: 'Client Report', path: '/staff/reports/client', icon: getModuleIcon(def.icon) });
      }
    }
    // 2. Transactions Group 
    else if (def.key === 'trades') {
      const hasTradeView = permissions.some(p => p.module === 'trades' && p.permission === 'tradeView' && p.granted);
      const hasPlanView = permissions.some(p => p.module === 'trades' && p.permission === 'planView' && p.granted);
      
      if (hasPlanView) {
        transactionsMenu.push({ name: 'Plan Txns', path: '/staff/payments/subscriptions', icon: getModuleIcon('CreditCard') });
      }
      if (hasTradeView) {
        transactionsMenu.push({ name: 'Trade Txns', path: '/staff/payments/trades', icon: getModuleIcon('Activity') });
      }
    }
    // 3. Settings Group (support, staff, settings)
    else if (def.key === 'support' || def.key === 'staff') {
      if (grantedModules.has(def.key)) {
        settingsMenu.push({ name: def.label, path: MODULE_PATHS[def.key] || `/staff/${def.key}`, icon: getModuleIcon(def.icon) });
      }
    }
    // 4. Main Menu (default modules: clients, preopen, plans, marketWatch, strategies)
    else if (grantedModules.has(def.key)) {
      mainMenu.push({ name: def.label, path: MODULE_PATHS[def.key] || `/staff/${def.key}`, icon: getModuleIcon(def.icon) });
    }
  });

  const finalGroups: MenuGroup[] = [
    {
      label: 'Main Menu',
      items: [
        { name: 'Dashboard', path: '/staff', icon: LayoutDashboard },
        ...mainMenu,
      ],
    }
  ];

  if (reportsMenu.length > 0) {
    finalGroups.push({
      label: 'Reports',
      items: reportsMenu,
    });
  }

  if (transactionsMenu.length > 0) {
    finalGroups.push({
      label: 'Transactions',
      items: transactionsMenu,
    });
  }

  if (settingsMenu.length > 0) {
    finalGroups.push({
      label: 'Settings',
      items: settingsMenu,
    });
  }

  return finalGroups;
};

export const Sidebar: React.FC<SidebarProps> = ({ isAdmin = true, staffPermissions }) => {
  const pathname = usePathname();
  const { clients = [], activeUser } = useAppViewModel();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [isDark, setIsDark] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [userName, setUserName] = useState('');
  const [userId, setUserId] = useState('');
  const [sidebarEmail, setSidebarEmail] = useState('');
  const [openTicketsCount, setOpenTicketsCount] = useState(0);
  const [strategiesCount, setStrategiesCount] = useState(0);
  const [brandLogo, setBrandLogo] = useState('');
  const [brandName, setBrandName] = useState('');
  const [brandTitle, setBrandTitle] = useState('');
  const [showClientStrategy, setShowClientStrategy] = useState(true);
  const [showClientProfile, setShowClientProfile] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const storedLogo = localStorage.getItem('growffiy_brand_logo');
    const storedName = localStorage.getItem('growffiy_brand_name');
    const storedTitle = localStorage.getItem('growffiy_brand_title');
    const storedStrat = localStorage.getItem('growffiy_show_client_strategy');
    const storedProf = localStorage.getItem('growffiy_show_client_profile');
    if (storedLogo) setBrandLogo(storedLogo);
    if (storedName) setBrandName(storedName);
    if (storedTitle) { setBrandTitle(storedTitle); document.title = storedTitle; }
    if (storedStrat !== null) setShowClientStrategy(storedStrat !== 'false');
    if (storedProf !== null) setShowClientProfile(storedProf !== 'false');

    const fetchBranding = async () => {
      try {
        const res = await api.get(API_ENDPOINTS.SETTINGS);
        if (res.success && res.settings) {
          const logo = res.settings.app_logo || '';
          const name = res.settings.app_name || 'Growffi';
          const title = res.settings.app_title || 'Growffi — Algo Trading Terminal';
          const desc = res.settings.meta_description || '';
          const keywords = res.settings.meta_keywords || '';
          const gaId = res.settings.google_analytics_id || '';
          const footerText = res.settings.footer_text || '';
          const stratToggle = res.settings.show_client_strategy ?? 'true';
          const profToggle = res.settings.show_client_profile ?? 'true';
          const zerodhaToggle = res.settings.show_zerodha_connect ?? 'true';

          setBrandLogo(logo); setBrandName(name); setBrandTitle(title);
          setShowClientStrategy(stratToggle !== 'false');
          setShowClientProfile(profToggle !== 'false');
          document.title = title;

          localStorage.setItem('growffiy_brand_logo', logo);
          localStorage.setItem('growffiy_brand_name', name);
          localStorage.setItem('growffiy_brand_title', title);
          localStorage.setItem('growffiy_meta_description', desc);
          localStorage.setItem('growffiy_meta_keywords', keywords);
          localStorage.setItem('growffiy_footer_text', footerText);
          localStorage.setItem('growffiy_show_client_strategy', stratToggle);
          localStorage.setItem('growffiy_show_client_profile', profToggle);
          localStorage.setItem('growffiy_show_zerodha_connect', zerodhaToggle);
          injectGA(gaId);
        }
      } catch { }
    };

    const injectGA = (gaId: string) => {
      if (!gaId || document.getElementById('growffiy-ga')) return;
      const script = document.createElement('script');
      script.id = 'growffiy-ga';
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
      document.head.appendChild(script);
      const inline = document.createElement('script');
      inline.textContent = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`;
      document.head.appendChild(inline);
    };
    fetchBranding();

    const handleBrandingUpdate = () => fetchBranding();
    window.addEventListener('branding-updated', handleBrandingUpdate);
    return () => window.removeEventListener('branding-updated', handleBrandingUpdate);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('growffiy_theme');
      const prefersDark = saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
      setIsDark(prefersDark);
      document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
      const savedCollapse = localStorage.getItem('growffiy_sidebar_collapsed');
      const isCollapsed = savedCollapse === 'true';
      setCollapsed(isCollapsed);
      document.documentElement.style.setProperty('--sidebar-width', isCollapsed ? '64px' : '260px');
    }
  }, []);

  const toggleTheme = useCallback((dark: boolean) => {
    setIsDark(dark);
    const theme = dark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('growffiy_theme', theme);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const urlImpersonateId = searchParams.get('impersonate');
      if (urlImpersonateId) {
        sessionStorage.setItem('growffiy_impersonate_id', urlImpersonateId);
      }
      const impersonateId = urlImpersonateId || sessionStorage.getItem('growffiy_impersonate_id');

      const storedName = localStorage.getItem('growffiy_logged_in_user_name');
      const storedId = impersonateId || localStorage.getItem('growffiy_logged_in_user_id');
      const storedRole = impersonateId ? 'client' : localStorage.getItem('growffiy_logged_in_user_role');

      if (impersonateId) {
        setUserId(impersonateId);
        // Fetch real profile for impersonated user
        fetch(`/api/auth/profile?userId=${impersonateId}`)
          .then(r => r.json())
          .then((res: any) => {
            if (res.success && res.user) {
              setUserName(res.user.name || impersonateId);
              setSidebarEmail(res.user.email || '');
            } else {
              setUserName(impersonateId);
            }
          })
          .catch(() => setUserName(impersonateId));
      } else {
        setUserName(storedName || (isAdmin ? 'Admin' : storedRole === 'staff' ? 'Staff' : 'Client'));
        setUserId(storedId || '');
      }
    }
  }, [isAdmin, staffPermissions]);

  useEffect(() => {
    const fetchCounts = async () => {
      try {
        // Only fetch admin ticket counts if actual admin (not staff)
        const isActualAdmin = isAdmin && !staffPermissions;
        const url = isActualAdmin
          ? '/api/support/tickets?all=true'
          : `/api/support/tickets?userId=${userId}`;
        if ((isActualAdmin || userId) && !staffPermissions) {
          const res = await fetch(url);
          const data = await res.json();
          if (data.success && data.tickets) {
            const count = data.tickets.filter((t: any) => t.status === 'open').length;
            setOpenTicketsCount(count);
          }
        }

        if (isActualAdmin) {
          const stratRes = await fetch('/api/admin/strategies');
          const stratData = await stratRes.json();
          if (stratData.success && stratData.strategies) {
            setStrategiesCount(stratData.strategies.length);
          }
        }
      } catch (err) {
        console.error('Failed to fetch counts in sidebar:', err);
      }
    };

    fetchCounts();
    const interval = setInterval(fetchCounts, 15000);
    return () => clearInterval(interval);
  }, [isAdmin, userId]);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 1024);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    const handler = () => setSidebarOpen((p) => !p);
    window.addEventListener('toggle-sidebar', handler);
    return () => window.removeEventListener('toggle-sidebar', handler);
  }, []);
  const handleToggleGroup = useCallback((name: string) => {
    if (collapsed) return;
    setOpenGroups((prev) => ({ ...prev, [name]: !prev[name] }));
  }, [collapsed]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('growffiy_sidebar_collapsed', String(next));
        document.documentElement.style.setProperty('--sidebar-width', next ? '64px' : '260px');
      }
      return next;
    });
  }, []);

  const handleNavigate = useCallback(() => {
    if (isMobile) setSidebarOpen(false);

    // Verify session immediately when any side menu item is clicked
    if (typeof window !== 'undefined') {
      const activeUser = localStorage.getItem('growffiy_logged_in_user_id');
      const activeUserRole = localStorage.getItem('growffiy_logged_in_user_role');
      const authToken = localStorage.getItem('growffiy_auth_token');

      if (!activeUser || !authToken) {
        localStorage.removeItem('growffiy_logged_in_user_id');
        localStorage.removeItem('growffiy_logged_in_user_role');
        localStorage.removeItem('growffiy_auth_token');
        window.location.href = isAdmin ? '/admin/login?reason=session_expired' : staffPermissions ? '/staff/login?reason=session_expired' : '/login?reason=session_expired';
        return;
      }

      fetch('/api/auth/verify-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: activeUser, role: activeUserRole, token: authToken })
      })
        .then(r => r.json())
        .then(res => {
          if (!res.success || !res.valid) {
            localStorage.removeItem('growffiy_logged_in_user_id');
            localStorage.removeItem('growffiy_logged_in_user_role');
            localStorage.removeItem('growffiy_auth_token');
            localStorage.removeItem('growffiy_logged_in_user_name');
            localStorage.removeItem('growffiy_logged_in_user_email');
            window.location.href = isAdmin ? '/admin/login?reason=session_expired' : staffPermissions ? '/staff/login?reason=session_expired' : '/login?reason=session_expired';
          }
        })
        .catch(() => {});
    }
  }, [isMobile, isAdmin, staffPermissions]);

  const handleLogout = useCallback(() => {
    if (typeof window !== 'undefined') {
      const isImpersonating = !!sessionStorage.getItem('growffiy_impersonate_id');
      if (isImpersonating) {
        sessionStorage.removeItem('growffiy_impersonate_id');
        window.location.replace('/admin/clients');
        return;
      }
      localStorage.removeItem('growffiy_logged_in_user_id');
      localStorage.removeItem('growffiy_logged_in_user_role');
      localStorage.removeItem('growffiy_logged_in_user_name');
      localStorage.removeItem('growffiy_logged_in_user_email');
      localStorage.removeItem('growffiy_staff_permissions');
      window.location.replace(isAdmin ? '/admin/login' : staffPermissions ? '/staff/login' : '/login');
    }
  }, [isAdmin, staffPermissions]);
  const groups = React.useMemo(() => {
    let filteredGroups: MenuGroup[];

    if (staffPermissions) {
      filteredGroups = staffGroups(staffPermissions);
    } else {
      const rawGroups = isAdmin ? adminGroups : userGroups;

      // For client users, filter based on product type
      // Check product type FIRST before showing any UI - don't show then hide
      filteredGroups = rawGroups;
      if (!isAdmin && activeUser?.client?.productType) {
        const productTypeName = activeUser.client.productType.name.toLowerCase();
        const isAlgoProduct = productTypeName.includes('algo');

        if (!isAlgoProduct) {
          // Remove Trading and Strategy group items for non-algo products
          filteredGroups = rawGroups.map((group) => ({
            ...group,
            items: (group.label === 'Trading' || group.label === 'Strategy')
              ? []
              : group.items.filter((item) => {
                if (item.name === 'Live Trade') return false;
                if (item.name === 'Report') return false;
                if (item.name === 'Strategy') return false;
                if (item.name === 'Add Strategy') return false;
                return true;
              })
          })).filter((group) => group.items.length > 0);
        }
      } else if (!isAdmin && !activeUser?.client?.productType) {
        // If product type is not loaded yet, show minimal UI to avoid flash
        // Only show Dashboard and Subscription Plans until product type is confirmed
        filteredGroups = rawGroups.map((group) => ({
          ...group,
          items: group.items.filter((item) => {
            // Only show safe items that don't depend on product type
            if (item.name === 'Dashboard') return true;
            if (item.name === 'Subscription Plans') return true;
            if (item.name === 'Payment History') return true;
            if (item.name === 'Support') return true;
            return false;
          })
        })).filter((group) => group.items.length > 0);
      }

      // Apply Admin Feature Toggles for Client Portal
      if (!isAdmin) {
        filteredGroups = filteredGroups.map((group) => {
          if (group.label === 'Strategy' && !showClientStrategy) {
            return { ...group, items: [] };
          }
          return {
            ...group,
            items: group.items.filter((item) => {
              if (item.name === 'Profile' && !showClientProfile) return false;
              if ((item.name === 'Strategy' || item.name === 'Add Strategy') && !showClientStrategy) return false;
              return true;
            })
          };
        }).filter((group) => group.items.length > 0);
      }
    }

    return filteredGroups.map((group) => ({
      ...group,
      items: group.items.map((item) => {
        if (item.name === 'Clients') {
          return { ...item, badge: clients.length };
        }
        if (item.name === 'Strategies') {
          return { ...item, badge: strategiesCount };
        }
        if (item.name === 'Support') {
          return { ...item, badge: openTicketsCount };
        }
        return item;
      }),
    }));
  }, [isAdmin, staffPermissions, clients.length, strategiesCount, openTicketsCount, activeUser]);

  useEffect(() => {
    const initialState: Record<string, boolean> = {};
    groups.forEach((g) => {
      g.items.forEach((item) => {
        if (item.isGroup) {
          const hasActive = item.subItems?.some((sub) => pathname === sub.path);
          initialState[item.name] = !!hasActive;
        }
      });
    });
    setOpenGroups(initialState);
  }, [pathname, groups]);

  const userEmail = sidebarEmail || (typeof window !== 'undefined'
    ? (localStorage.getItem('growffiy_logged_in_user_email') || activeUser?.email || '')
    : (activeUser?.email || ''));
  const userInitial = userName.charAt(0).toUpperCase();

  return (
    <>
      <style>{`
        @media (max-width: 1024px) {
          .${styles.overlay.replace(/:.*/, '')} {
            display: block;
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.5);
            z-index: 999;
            backdrop-filter: blur(4px);
          }
          .${styles.sidebar.split(' ')[0]} {
            width: 280px !important;
          }
          .${styles.sidebar.split(' ')[0]}.${styles.sidebarOpen.split(' ')[0]} {
            width: 100% !important;
            max-width: 320px !important;
          }
        }
        @media (max-width: 480px) {
          .${styles.sidebar.split(' ')[0]}.${styles.sidebarOpen.split(' ')[0]} {
            max-width: 100% !important;
            width: 100% !important;
          }
        }
      `}</style>
      {isMobile && sidebarOpen && (
        <div className={styles.overlay} onClick={() => setSidebarOpen(false)} />
      )}
      {isMobile && (
        <button
          className={styles.toggleBtn}
          onClick={() => setSidebarOpen((p) => !p)}
          aria-label="Toggle sidebar"
        >
          {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      )}
      <aside
        className={`${styles.sidebar} ${isMobile && sidebarOpen ? styles.sidebarOpen : ''} ${collapsed ? styles.collapsed : ''}`}
      >
        {/* Brand */}
        <div className={styles.brand}>
          <div className={styles.brandLogo}>
            {brandLogo ? <img src={brandLogo} alt={brandName} /> : <img src="/logo.png" alt={brandName} style={{ filter: 'brightness(0) invert(1)' }} />}
          </div>
          <span className={styles.brandText}>{brandName.toUpperCase()}</span>
          {!isMobile && (
            <button
              onClick={toggleCollapsed}
              className={styles.collapseBtn}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeft size={16} /> : <PanelLeftClose size={16} />}
            </button>
          )}
        </div>

        {/* Search */}
        <div className={styles.searchWrapper} style={{ position: 'relative' }}>
          <Search size={14} className={styles.searchIcon} />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search menu..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Menu */}
        <nav className={styles.menuContainer}>
          {groups.map((group) => (
            <SidebarGroup
              key={group.label}
              group={group}
              pathname={pathname}
              openGroups={openGroups}
              onToggleGroup={handleToggleGroup}
              onNavigate={handleNavigate}
              searchQuery={searchQuery}
            />
          ))}
        </nav>

        {/* Footer */}
        <div className={styles.footer}>
          {/* Profile */}
          <div className={styles.profile}>
            <div className={styles.avatar}>{userInitial}</div>
            <div className={styles.profileInfo}>
              <div className={styles.profileName}>{userName}</div>
              <div className={styles.profileEmail}>{userEmail}</div>
            </div>
            <button className={styles.logoutBtn} onClick={handleLogout} title="Logout">
              <LogOut size={15} />
            </button>
          </div>

          {/* Upward Trading Trend Graphic matching reference design */}
          {!collapsed && (
            <div
              aria-hidden="true"
              style={{
                marginTop: '10px',
                paddingTop: '6px',
                height: '40px',
                width: '100%',
                position: 'relative',
                overflow: 'hidden',
                pointerEvents: 'none'
              }}
            >
              <svg
                viewBox="0 0 200 40"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={{ width: '100%', height: '100%' }}
              >
                <defs>
                  <linearGradient id="sidebarTrendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="sidebarTrendLine" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#0284c7" />
                    <stop offset="60%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#7dd3fc" />
                  </linearGradient>
                </defs>
                <path
                  d="M0,38 Q50,36 90,24 T182,8 L182,40 L0,40 Z"
                  fill="url(#sidebarTrendFill)"
                />
                <path
                  d="M0,38 Q50,36 90,24 T182,8"
                  stroke="url(#sidebarTrendLine)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <polygon
                  points="182,4 190,8 184,13 184,9"
                  fill="#7dd3fc"
                />
                <circle cx="90" cy="24" r="2.5" fill="#38bdf8" />
                <circle cx="140" cy="14" r="2.5" fill="#7dd3fc" />
                <circle cx="182" cy="8" r="3" fill="#ffffff" />
              </svg>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
