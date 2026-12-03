import { useMutation } from "@tanstack/react-query";
import { Languages, LogOut, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useNavigate } from "react-router";
import { toast } from "sonner";

import { api, queryClient } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCurrentUser, useLanguage, useTheme } from "@/lib/hooks";
import { languages } from "@/lib/i18n";

function ThemeToggle() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const nextTheme = theme === "dark" ? "light" : "dark";
  const switchLabel =
    nextTheme === "dark" ? t("layout.switchToDark") : t("layout.switchToLight");

  return (
    <Button
      variant="outline"
      size="icon"
      title={switchLabel}
      onClick={() => setTheme(nextTheme)}
    >
      {theme === "dark" ? <Sun /> : <Moon />}
      <span className="sr-only">{switchLabel}</span>
    </Button>
  );
}

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const language = useLanguage();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="icon" title={t("layout.language")} />
        }
      >
        <Languages />
        <span className="sr-only">{t("layout.language")}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={language}
          onValueChange={(code: string) => void i18n.changeLanguage(code)}
        >
          {languages.map((option) => (
            <DropdownMenuRadioItem key={option.code} value={option.code}>
              {option.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Layout() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const navigate = useNavigate();
  const roleLabel = t(`enums.roles.${user.role}`);
  const roleDescription = user.stream
    ? `${roleLabel}, ${t(`enums.streams.${user.stream}`).toLowerCase()}`
    : roleLabel;

  const signOut = useMutation({
    mutationFn: api.logout,
    onSuccess: async () => {
      queryClient.clear();
      await navigate("/login");
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
        <span className="mr-4 font-semibold">Commit Radar</span>
        <nav>
          <NavLink to="/" end className={buttonVariants({ variant: "ghost" })}>
            {t("layout.students")}
          </NavLink>
          <NavLink
            to="/calendar"
            className={buttonVariants({ variant: "ghost" })}
          >
            {t("layout.calendar")}
          </NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden sm:inline">{user.displayName}</span>
          <Badge variant="secondary" className="hidden sm:inline-flex">
            {roleDescription}
          </Badge>
          <LanguageSwitcher />
          <ThemeToggle />
          <Button
            variant="ghost"
            size="icon"
            title={t("layout.signOut")}
            disabled={signOut.isPending}
            onClick={() => signOut.mutate()}
          >
            <LogOut />
            <span className="sr-only">{t("layout.signOut")}</span>
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </>
  );
}
