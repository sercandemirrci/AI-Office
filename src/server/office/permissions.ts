export const permissions = [
  "gorev_ozeti", "rol_katalogu", "plan", "kullanim_ozeti", "oku", "taslak", "dal", "test", "arastir", "gorsel",
] as const;
export type Permission = (typeof permissions)[number];

export const permissionLabels: Record<Permission, string> = {
  gorev_ozeti: "Görev özetlerini okuma", rol_katalogu: "Rol kataloğunu okuma", plan: "Plan hazırlama", kullanim_ozeti: "Kullanım özetlerini okuma",
  oku: "Proje kayıtlarını okuma", taslak: "Taslak yazma", dal: "Ayrı dalda çalışma", test: "Test çalıştırma", arastir: "Araştırma", gorsel: "Görsel hazırlama",
};
