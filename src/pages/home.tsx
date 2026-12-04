import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Image, Settings, ShieldCheck, Smartphone } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export function HomePage() {
  const { t } = useTranslation();

  const cards = [
    {
      to: "/package-parse",
      icon: ShieldCheck,
      title: t("home.cards.health.title"),
      description: t("home.cards.health.description"),
    },
    {
      to: "/image-process",
      icon: Image,
      title: t("home.cards.images.title"),
      description: t("home.cards.images.description"),
    },
    {
      to: "/icon-generator",
      icon: Smartphone,
      title: t("home.cards.icons.title"),
      description: t("home.cards.icons.description"),
    },
    {
      to: "/settings",
      icon: Settings,
      title: t("home.cards.settings.title"),
      description: t("home.cards.settings.description"),
    },
  ];

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="text-sm font-medium text-muted-foreground">{t("app.tagline")}</p>
        <h1 className="text-3xl font-bold tracking-tight">{t("home.title")}</h1>
        <p className="text-muted-foreground">{t("home.subtitle")}</p>
        <Link to="/package-parse" className={buttonVariants()}>
          {t("home.start")}
          <ArrowRight className="ml-2 h-4 w-4" />
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
          <Link key={card.to} to={card.to} className="block">
            <Card className="h-full transition-colors hover:border-primary/50 hover:bg-accent/40">
              <CardHeader className="flex flex-row items-start gap-3 space-y-0">
                <Icon className="mt-0.5 h-5 w-5 text-muted-foreground" />
                <div className="space-y-1">
                  <CardTitle className="text-base">{card.title}</CardTitle>
                  <CardDescription>{card.description}</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <span className="inline-flex items-center text-sm font-medium text-primary">
                  {t("actions.select")}
                  <ArrowRight className="ml-1 h-4 w-4" />
                </span>
              </CardContent>
            </Card>
          </Link>
          );
        })}
      </div>

      <div className="rounded-lg border border-dashed bg-muted/30 p-4 text-sm text-muted-foreground">
        {t("home.notice")}
      </div>
    </div>
  );
}
