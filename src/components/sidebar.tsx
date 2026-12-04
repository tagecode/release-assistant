import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Package } from "lucide-react";
import { cn } from "@/lib/utils";
import { NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

export interface NavItem {
  titleKey: string;
  path?: string;
  icon?: React.ReactNode;
  children?: NavItem[];
}

interface SidebarProps {
  navItems: NavItem[];
  className?: string;
}

interface SidebarMenuItemProps {
  item: NavItem;
  level?: number;
}

function SidebarMenuItem({ item, level = 0 }: SidebarMenuItemProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const hasChildren = Boolean(item.children?.length);
  const hasActiveChild = hasChildren
    ? item.children!.some((child) => child.path === location.pathname)
    : false;
  const [isExpanded, setIsExpanded] = useState(hasActiveChild);

  useEffect(() => {
    if (hasActiveChild) {
      setIsExpanded(true);
    }
  }, [hasActiveChild]);

  if (hasChildren) {
    return (
      <li>
        <button
          type="button"
          onClick={() => setIsExpanded((expanded) => !expanded)}
          className={cn(
            "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
            level > 0 && "ml-4",
          )}
        >
          {item.icon}
          <span className="flex-1 text-left">{t(item.titleKey)}</span>
          {isExpanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </button>
        {isExpanded && (
          <ul className="mt-1 space-y-1">
            {item.children!.map((child) => (
              <SidebarMenuItem key={child.path ?? child.titleKey} item={child} level={level + 1} />
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <li>
      <NavLink
        to={item.path!}
        className={({ isActive }) =>
          cn(
            "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
            level > 0 && "ml-4",
            isActive && "bg-accent text-accent-foreground",
          )
        }
      >
        {item.icon}
        <span className="flex-1">{t(item.titleKey)}</span>
      </NavLink>
    </li>
  );
}

export function Sidebar({ navItems, className }: SidebarProps) {
  const { t } = useTranslation();

  return (
    <aside
      className={cn(
        "flex h-screen w-64 flex-col border-r bg-background",
        className,
      )}
    >
      <div className="flex h-16 items-center gap-2 border-b px-6">
        <Package className="h-5 w-5" />
        <h1 className="text-lg font-semibold">{t("app.name")}</h1>
      </div>
      <nav className="flex-1 overflow-y-auto p-4">
        <ul className="space-y-1">
          {navItems.map((item) => (
            <SidebarMenuItem key={item.path ?? item.titleKey} item={item} />
          ))}
        </ul>
      </nav>

      <div className="space-y-1 border-t p-4 text-xs text-muted-foreground">
        <p>{t("app.tagline")}</p>
        <p>
          {t("footer.local")} · {t("app.version")}
        </p>
      </div>
    </aside>
  );
}
