import { useTranslation } from "react-i18next";
import { isRouteErrorResponse, Link, useRouteError } from "react-router";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <Card className="mx-auto max-w-sm">
      <CardHeader>
        <CardTitle>{t("errors.notFoundTitle")}</CardTitle>
        <CardDescription>{t("errors.notFoundDescription")}</CardDescription>
      </CardHeader>
      <CardFooter>
        <Link to="/" className={buttonVariants()}>
          {t("errors.backToStudents")}
        </Link>
      </CardFooter>
    </Card>
  );
}

export function RouteError() {
  const { t } = useTranslation();
  const error = useRouteError();
  const isNotFound = isRouteErrorResponse(error) && error.status === 404;
  if (isNotFound) return <NotFoundPage />;

  const message =
    error instanceof Error ? error.message : t("errors.unexpected");
  return (
    <Card className="mx-auto my-6 max-w-sm">
      <CardHeader>
        <CardTitle>{t("errors.somethingWentWrong")}</CardTitle>
        <CardDescription>{message}</CardDescription>
      </CardHeader>
      <CardFooter>
        <Button variant="outline" onClick={() => window.location.reload()}>
          {t("errors.reload")}
        </Button>
      </CardFooter>
    </Card>
  );
}
