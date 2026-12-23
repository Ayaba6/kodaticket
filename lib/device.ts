import { supabase } from "./supabase";

export type Position = { lat: number; lng: number; accuracy: number };

export function getPosition(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Ce téléphone ne donne pas sa position"));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
      (e) => reject(new Error(e.code === 1
        ? "Autorisez la localisation pour Kodaticket dans votre navigateur"
        : "Position introuvable. Activez le GPS et rapprochez-vous de l'extérieur.")),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

/** Réduit la photo pour les connexions lentes, puis l'envoie dans l'espace privé. */
export async function uploadPhoto(file: File, userId: string): Promise<string> {
  const image = await createImageBitmap(file).catch(() => { throw new Error("Photo illisible, reprenez-la"); });
  const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.75));
  if (!blob) throw new Error("Photo illisible, reprenez-la");
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from("preuves").upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw new Error("Envoi de la photo impossible, réessayez");
  return path;
}

export async function photoUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("preuves").createSignedUrl(path, 60);
  if (error || !data) throw new Error("Photo introuvable");
  return data.signedUrl;
}
