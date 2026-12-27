import { ensurePageStringsLoaded } from "../../i18n/config";

/** The measurements panel with the texts only it shows (Journal and Settings). */
export async function loadMeasurementsPanel() {
  const [module] = await Promise.all([
    import("./MeasurementsPanel"),
    ensurePageStringsLoaded("progressPhotos"),
  ]);
  return { default: module.MeasurementsPanel };
}
