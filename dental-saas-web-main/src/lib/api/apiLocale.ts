let activeLocale = "en";

export function setApiLocale(locale: string): void {
    activeLocale = locale;
}

export function getApiLocale(): string {
    return activeLocale;
}
