import { apiClient } from "@/lib/api";
import { ClinicThemeId, Tenant } from "@/types";

export const clinicApi = {
  uploadLogo(file: File): Promise<{ tenant: Tenant }> {
    const formData = new FormData();
    formData.append("logo", file);
    return apiClient.post<{ tenant: Tenant }>("/clinic/logo", formData);
  },

  updateLogoNeedsLightBg(logoNeedsLightBg: boolean): Promise<{ tenant: Tenant }> {
    return apiClient.patch<{ tenant: Tenant }>("/clinic/branding", {
      logo_needs_light_bg: logoNeedsLightBg,
    });
  },

  updateTheme(theme: ClinicThemeId): Promise<{ tenant: Tenant }> {
    return apiClient.patch<{ tenant: Tenant }>("/clinic/theme", { theme });
  },
};
