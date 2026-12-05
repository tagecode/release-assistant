import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import {
  FileSearch,
  FileText,
  Home,
  Image,
  Key,
  Lock,
  Package,
  Radius,
  Ruler,
  Settings,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import i18n from "@/i18n";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { ToastProvider } from "@/components/toast";
import { Layout } from "@/components/layout";
import { NavItem } from "@/components/sidebar";
import { HomePage } from "@/pages/home";
import { SettingsPage } from "@/pages/settings";
import { PackageInfoPage } from "@/pages/package-info";
import { PackageParsePage } from "@/pages/package-parse";
import { ImageProcessPage } from "@/pages/image-process";
import { ImageRadiusPage } from "@/pages/image-radius";
import { IconGeneratorPage } from "@/pages/icon-generator";
import { UuidGeneratorPage } from "@/pages/uuid-generator";
import { PasswordGeneratorPage } from "@/pages/password-generator";
import { ApkSignaturePage } from "@/pages/apk-signature";

function AppShell() {
  const navItems: NavItem[] = [
    {
      titleKey: "nav.home",
      path: "/",
      icon: <Home className="h-4 w-4" />,
    },
    {
      titleKey: "nav.health",
      icon: <Package className="h-4 w-4" />,
      children: [
        {
          titleKey: "nav.fileInfo",
          path: "/package-info",
          icon: <FileText className="h-4 w-4" />,
        },
        {
          titleKey: "nav.packageParse",
          path: "/package-parse",
          icon: <FileSearch className="h-4 w-4" />,
        },
        {
          titleKey: "nav.apkSignature",
          path: "/apk-signature",
          icon: <ShieldCheck className="h-4 w-4" />,
        },
      ],
    },
    {
      titleKey: "nav.generate",
      icon: <Key className="h-4 w-4" />,
      children: [
        {
          titleKey: "nav.uuid",
          path: "/uuid-generator",
          icon: <Key className="h-4 w-4" />,
        },
        {
          titleKey: "nav.password",
          path: "/password-generator",
          icon: <Lock className="h-4 w-4" />,
        },
      ],
    },
    {
      titleKey: "nav.images",
      icon: <Image className="h-4 w-4" />,
      children: [
        {
          titleKey: "nav.resize",
          path: "/image-process",
          icon: <Ruler className="h-4 w-4" />,
        },
        {
          titleKey: "nav.radius",
          path: "/image-radius",
          icon: <Radius className="h-4 w-4" />,
        },
        {
          titleKey: "nav.icons",
          path: "/icon-generator",
          icon: <Smartphone className="h-4 w-4" />,
        },
      ],
    },
    {
      titleKey: "nav.settings",
      path: "/settings",
      icon: <Settings className="h-4 w-4" />,
    },
  ];


  return (
    <Routes>
      <Route path="/" element={<Layout navItems={navItems} />}>
        <Route index element={<HomePage />} />
        <Route path="package-info" element={<PackageInfoPage />} />
        <Route path="package-parse" element={<PackageParsePage />} />
        <Route path="apk-signature" element={<ApkSignaturePage />} />
        <Route path="uuid-generator" element={<UuidGeneratorPage />} />
        <Route path="password-generator" element={<PasswordGeneratorPage />} />
        <Route path="image-process" element={<ImageProcessPage />} />
        <Route path="image-radius" element={<ImageRadiusPage />} />
        <Route path="icon-generator" element={<IconGeneratorPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

function App() {
  return (
    <I18nextProvider i18n={i18n}>
      <SettingsProvider>
          <ToastProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </ToastProvider>
        </SettingsProvider>
    </I18nextProvider>
  );
}

export default App;
