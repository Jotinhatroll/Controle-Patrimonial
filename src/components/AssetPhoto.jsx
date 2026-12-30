import React, { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Save } from "lucide-react";
import { preparePhoto, readPhoto, savePhoto } from "../lib/assetPhoto.js";

function usePhotoUrl(blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

export default function AssetPhoto({
  client,
  asset,
  canEdit,
  busy,
  runAction,
}) {
  const [current, setCurrent] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const mounted = useRef(false);
  const gallery = useRef(null);
  const camera = useRef(null);
  const currentUrl = usePhotoUrl(current);
  const draftUrl = usePhotoUrl(draft);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    setLoading(true);
    readPhoto(client, asset.id)
      .then((photo) => {
        if (active) setCurrent(photo);
      })
      .catch((e) => {
        if (active)
          setError(
            "Não foi possível consultar a foto: " +
              (e.message || "verifique a conexão."),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [client, asset.id]);
  async function choose(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canEdit || busy || processing) return;
    setProcessing(true);
    setError("");
    setMessage("");
    try {
      const photo = await preparePhoto(file);
      if (mounted.current) setDraft(photo);
    } catch (e) {
      if (mounted.current) {
        setDraft(null);
        setError(e.message);
      }
    } finally {
      if (mounted.current) setProcessing(false);
    }
  }
  function save() {
    if (!canEdit || !draft || busy || processing) return;
    return runAction(async () => {
      setError("");
      setMessage("");
      try {
        await savePhoto(client, asset.id, draft);
        if (mounted.current) {
          setCurrent(draft);
          setDraft(null);
          setMessage("Foto salva com sucesso.");
        }
      } catch (e) {
        if (mounted.current)
          setError(
            "Não foi possível salvar a foto: " +
              (e.message || "tente novamente."),
          );
      }
    });
  }
  const disabled = busy || loading || processing;
  return (
    <section className="asset-photo-panel" aria-label="Foto do patrimônio">
      <div className="asset-photo-heading">
        <h3>Foto do patrimônio</h3>
        {canEdit && <small>JPG, PNG ou WEBP · até 20 MB</small>}
      </div>
      {draftUrl || currentUrl ? (
        <img
          className="asset-photo"
          src={draftUrl || currentUrl}
          alt={draftUrl ? "Prévia da nova foto" : "Foto de " + asset.nome}
        />
      ) : (
        <p className="asset-photo-placeholder">
          {loading
            ? "Consultando foto…"
            : error
              ? "Foto indisponível"
              : "Nenhuma foto cadastrada."}
        </p>
      )}
      {canEdit && (
        <>
          <input
            ref={gallery}
            type="file"
            accept="image/*"
            hidden
            onChange={choose}
          />
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={choose}
          />
          <div className="asset-photo-actions">
            <button
              type="button"
              className="secondary"
              disabled={disabled}
              onClick={() => gallery.current?.click()}
            >
              <ImagePlus size={16} />{" "}
              {current ? "Alterar foto" : "Adicionar foto"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={disabled}
              onClick={() => camera.current?.click()}
            >
              <Camera size={16} /> Tirar foto
            </button>
            {draft && (
              <>
                <button
                  type="button"
                  className="primary"
                  disabled={disabled}
                  onClick={save}
                >
                  <Save size={16} /> Salvar foto
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={disabled}
                  onClick={() => {
                    setDraft(null);
                    setError("");
                  }}
                >
                  Cancelar foto
                </button>
              </>
            )}
          </div>
          {draft && (
            <small>Prévia: a foto atual só será substituída ao salvar.</small>
          )}
        </>
      )}
      {processing && <p role="status">Preparando foto…</p>}
      {message && (
        <p role="status" className="asset-photo-success">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="asset-photo-error">
          {error}
        </p>
      )}
    </section>
  );
}
