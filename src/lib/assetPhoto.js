export const PHOTO_BUCKET = "patrimonio-fotos";
export const PHOTO_FILENAME = "foto.jpg";
export const MAX_PHOTO_BYTES = 750000;
export const MAX_INPUT_BYTES = 20 * 1024 * 1024;

export function photoPath(id) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    throw new Error("Patrimônio inválido.");
  return id.toLowerCase() + "/" + PHOTO_FILENAME;
}

export async function readPhoto(client, id) {
  const path = photoPath(id);
  const bucket = client.storage.from(PHOTO_BUCKET);
  const { data: files, error: listError } = await bucket.list(
    path.split("/")[0],
    {
      search: PHOTO_FILENAME,
      limit: 10,
    },
  );
  if (listError) throw listError;
  if (!files?.some((file) => file.name === PHOTO_FILENAME)) return null;
  const { data, error } = await bucket.download(
    path,
    {},
    { cache: "no-store" },
  );
  if (error) throw error;
  if (!data || data.type !== "image/jpeg")
    throw new Error("O arquivo salvo não é uma foto JPG válida.");
  return data;
}

export async function savePhoto(client, id, image) {
  if (
    !image ||
    image.type !== "image/jpeg" ||
    !image.size ||
    image.size > MAX_PHOTO_BYTES
  )
    throw new Error("Foto inválida ou acima do limite.");
  const { error } = await client.storage
    .from(PHOTO_BUCKET)
    .upload(photoPath(id), image, {
      upsert: true,
      contentType: "image/jpeg",
      cacheControl: "0",
    });
  if (error) throw error;
}

export async function preparePhoto(file) {
  if (
    !file ||
    !file.type?.startsWith("image/") ||
    file.type === "image/svg+xml"
  )
    throw new Error("Selecione uma foto JPG, PNG ou WEBP.");
  if (!file.size || file.size > MAX_INPUT_BYTES)
    throw new Error("Escolha uma foto de até 20 MB.");
  const uri = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = uri;
    await img.decode().catch(() => {
      throw new Error(
        "Formato não reconhecido. Tente uma foto JPG, PNG ou WEBP.",
      );
    });
    if (!img.naturalWidth || !img.naturalHeight)
      throw new Error("Não foi possível ler a foto.");
    const canvas = document.createElement("canvas");
    const scale = Math.min(
      1,
      1600 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    for (const reduction of [1, 0.75, 0.5]) {
      canvas.width = Math.max(
        1,
        Math.round(img.naturalWidth * scale * reduction),
      );
      canvas.height = Math.max(
        1,
        Math.round(img.naturalHeight * scale * reduction),
      );
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Não foi possível preparar a foto.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.88, 0.72, 0.55]) {
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (
          blob?.type === "image/jpeg" &&
          blob.size > 0 &&
          blob.size <= MAX_PHOTO_BYTES
        )
          return blob;
      }
    }
    throw new Error(
      "Não foi possível reduzir a foto. Escolha uma imagem menor.",
    );
  } finally {
    URL.revokeObjectURL(uri);
  }
}
