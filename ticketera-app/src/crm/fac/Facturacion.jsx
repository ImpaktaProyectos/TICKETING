// ===================== FACTURACIÓN =====================
// Trimestre, ventas, presupuestos, gastos, impuestos, contactos y ajustes. Módulo APARTE: no toca los números de los eventos.
// Las facturas emitidas se numeran y bloquean en el servidor (fac_emitir) con huella encadenada y, si está activo, se envían a Hacienda (VERI*FACTU).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Capa } from "../../Capa";
import { C, Icon, Tile, Badge, Seg, Sheet, Field, useIsMobile } from "../ui";
import * as fdb from "./facdb";
import { confirmar as preguntar } from "../../confirmar";
import { calcular, baseLinea, calcularGasto, eur, fechaES, num, IVAS, IRPFS, textoRecordatorio } from "./calculo";
import { webSubir } from "../crmdb";
import { periodo, modelos } from "./impuestos";
import { eventosFiscales } from "./eventosFiscal";
import { hoyISO, masDias, nuevoId, lineaVacia, gastoVacio, PAGOS, PLANTILLAS, COLORES, estadoDe, descargarBlob, CADA, proximaDe, FilaFactura, ElegirContacto, MiniPlantilla, telWa } from "./piezas";
import Trimestre from "./Trimestre";
import Impuestos from "./Impuestos";
import Presupuestos, { VerPresupuesto } from "./Presupuestos";
import FormGasto from "./FormGasto";
import Gestoria from "./Gestoria";
import Banco from "./Banco";
import Contabilidad from "./Contabilidad";
import { anioInicial } from "./contabilidad";
import Drive from "./Drive";
import Verifactu, { EstadoHacienda, porCorregir, ultimosRegistros } from "./Verifactu";
import { MOTIVOS, motivo, PAISES, paisConocido } from "./paises";

export default function Facturacion({ flash }) {
  const isMobile = useIsMobile();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [vista, setVista] = useState("trimestre");
  const [editor, setEditor] = useState(null);      // factura emitida en borrador (editable)
  const [ver, setVer] = useState(null);            // factura emitida (solo ver y acciones)
  const [gasto, setGasto] = useState(null);        // factura recibida
  const [contacto, setContacto] = useState(null);  // { ...contacto, alGuardar }
  const [busy, setBusy] = useState(false);
  const [recordar, setRecordar] = useState(null);  // factura a la que mandar un recordatorio de cobro
  const [recurrente, setRecurrente] = useState(null); // plantilla de factura que se repite
  const [anio, setAnio] = useState(+hoyISO().slice(0, 4)), [tri, setTri] = useState(Math.floor((+hoyISO().slice(5, 7) - 1) / 3) + 1);
  const [foco, setFoco] = useState(null);          // modelo que se abre al entrar en Impuestos
  const [gestoria, setGestoria] = useState(null);  // { anio, tri }
  const [verPres, setVerPres] = useState(null);    // presupuesto abierto
  const [evs, setEvs] = useState({});              // eventos por año: datos en bruto o { error }
  const [drive, setDrive] = useState(null);
  const [vf, setVf] = useState(null);              // conexión con VERI*FACTU
  const cargarVf = async () => { try { setVf(await fdb.verifactu("estado")); } catch { setVf(null); } };
  const cargarDrive = async () => { try { setDrive(await fdb.drive("estado")); } catch { setDrive(null); } };
  const cargarEventos = async (a) => { setEvs(o => ({ ...o, [a]: null })); try { const x = await fdb.cargarEventos(a); setEvs(o => ({ ...o, [a]: x })); } catch { setEvs(o => ({ ...o, [a]: { error: true } })); } };
  // Los eventos solo se piden al entrar en Impuestos o al preparar el paquete
  const anioEv = gestoria ? gestoria.anio : vista === "impuestos" ? anio : null;
  useEffect(() => { if (anioEv && d?.hayImpuestos && evs[anioEv] === undefined) cargarEventos(anioEv); }, [anioEv, !!d]);   // eslint-disable-line react-hooks/exhaustive-deps
  // La contabilidad arrastra saldos: necesita los eventos desde el primer año con datos
  const aniosConta = useMemo(() => { if (!d || vista !== "contabilidad") return []; const ini = anioInicial({ facturas: d.facturas, movimientos: d.movimientos, manuales: d.asientos }, anio); return Array.from({ length: anio - ini + 1 }, (_, i) => ini + i); }, [d, vista, anio]);
  useEffect(() => { if (d?.hayImpuestos) aniosConta.forEach(a => { if (evs[a] === undefined) cargarEventos(a); }); }, [aniosConta.join()]);   // eslint-disable-line react-hooks/exhaustive-deps
  const errorConta = aniosConta.some(a => evs[a]?.error);
  const evConta = useMemo(() => (d && aniosConta.length && aniosConta.every(a => evs[a] && !evs[a].error) ? aniosConta.flatMap(a => eventosFiscales({ ...evs[a], decisiones: d.decisiones })) : null), [d, aniosConta, evs]);
  const bruto = evs[anioEv];
  const eventos = useMemo(() => (bruto && !bruto.error && d ? eventosFiscales({ ...bruto, decisiones: d.decisiones }) : null), [bruto, d]);
  const M = useMemo(() => (d && eventos && vista === "impuestos" ? modelos({ facturas: d.facturas, trimestres: d.trimestres, emisor: d.emisor, ajustes: d.ajustes, eventos, anio, tri: tri || 1 }) : null), [d, eventos, vista, anio, tri]);
  const sincronizar = () => { if (drive?.conectado) fdb.drive("sincronizar").then(cargarDrive).catch(() => {}); };
  // Tras emitir o corregir: se envía a Hacienda en segundo plano. Si falla, el servidor lo repite solo
  const enviarHacienda = () => { if (vf?.activo) fdb.verifactu("enviar").then(x => { setVf(x); cargar(); }).catch(() => {}); };
  const cargar = async () => { try { const x = await fdb.cargar(); setD(x); setError(""); return x; } catch (e) { setError(e.message || "No se han podido cargar las facturas"); return null; } };
  useEffect(() => { (async () => {
    // Vuelta de Google: se termina la conexión con la sesión abierta y se limpia la dirección
    const q = new URLSearchParams(window.location.search);
    if (q.get("drive")) {
      const code = q.get("codigo"), estado = q.get("estado"); ["drive", "codigo", "estado"].forEach(k => q.delete(k));
      try { window.history.replaceState(null, "", window.location.pathname + (q.toString() ? `?${q}` : "")); } catch {}
      setVista("ajustes");
      if (code && estado) try { await fdb.drive("terminar", { code, estado }); flash("Google Drive conectado"); fdb.drive("sincronizar").then(cargarDrive).catch(() => {}); } catch (e) { flash(e.message, "warn"); }
      else flash("No se ha conectado Google Drive", "warn");
    }
    cargarDrive();
    const x = await cargar();
    if (x?.hayVerifactu) cargarVf();
    // Facturas que se repiten: al abrir, se preparan como borradores las que tocan (nunca se emiten solas)
    if (x?.hayRecurrentes && x.recurrentes.some(r => r.activa)) {
      try { const n = await fdb.generarRecurrentes(); if (n > 0) { flash(n === 1 ? "Se ha preparado 1 factura que se repite: está en borradores" : `Se han preparado ${n} facturas que se repiten: están en borradores`); await cargar(); } } catch {}
    }
  })(); }, []);
  const archivarPdf = async (em) => { const { pdfFactura } = await import("./pdfFactura"); const doc = await pdfFactura({ ...em, rectifica_codigo: d?.facturas.find(z => z.id === em.rectifica_id)?.codigo }, d?.emisor); const path = await fdb.subirArchivo(em, doc.output("blob")); await fdb.ponerArchivo(em.id, path); return path; };
  const run = async (fn, okMsg) => { setBusy(true); try { const r = await fn(); if (okMsg) flash(okMsg); return r ?? true; } catch (e) { flash(e.message || "Algo ha fallado", "warn"); return null; } finally { setBusy(false); } };

  if (error && !d) return <div style={{ ...C.panel, color: "var(--amber)", fontWeight: 640 }}>{error} <button onClick={cargar} style={{ ...C.btnSm, marginLeft: 8 }}>Reintentar</button></div>;
  if (!d) return <div style={{ color: "var(--muted)", padding: 30, textAlign: "center" }}>Cargando facturación…</div>;
  const E = d.emisor;
  const nuevaFactura = (base = {}) => {
    if (!E) { setVista("ajustes"); flash("Primero tus datos fiscales: solo se piden una vez", "warn"); return; }
    setEditor({ tipo: "emitida", estado: "borrador", fecha: hoyISO(), vencimiento: masDias(hoyISO(), E.vencimiento_dias ?? 30), lineas: [lineaVacia(Number(E.iva_def ?? 21))], irpf_pct: Number(E.irpf_def || 0), forma_pago: E.iban ? "Transferencia" : "", plantilla: E.plantilla, contacto: {}, ...base });
  };
  const nuevoPresupuesto = (base = {}) => {
    if (!E) { setVista("ajustes"); flash("Primero tus datos fiscales: solo se piden una vez", "warn"); return; }
    setEditor({ presupuesto: true, estado: "borrador", fecha: hoyISO(), validez: masDias(hoyISO(), 30), lineas: [lineaVacia(Number(E.iva_def ?? 21))], irpf_pct: Number(E.irpf_def || 0), forma_pago: E.iban ? "Transferencia" : "", plantilla: E.plantilla, contacto: {}, ...base });
  };
  const verFactura = (f) => f.tipo === "recibida" ? setGasto(f) : f.estado === "borrador" ? setEditor(f) : setVer(f);
  // Si el trimestre ya consta como presentado, se avisa antes de cambiar sus sumas
  const permitir = async (...fs) => {
    const P = fs.filter(Boolean).map(periodo).find(p => Object.keys(d.trimestres.find(t => t.anio === p.anio && t.tri === p.tri)?.presentados || {}).length);
    return !P || preguntar(`El ${P.tri}T ${P.anio} ya consta como presentado. ¿Continuar y cambiar sus importes?`);
  };
  const VISTAS = [{ k: "trimestre", t: "Trimestre", i: "chart" }, { k: "ventas", t: "Ventas", i: "file" }, ...(d.hayImpuestos ? [{ k: "presupuestos", t: "Presupuestos", i: "clipboard" }] : []), { k: "gastos", t: "Gastos", i: "receipt" }, ...(d.hayBanco ? [{ k: "banco", t: "Banco", i: "bank" }] : []), ...(d.hayImpuestos ? [{ k: "impuestos", t: "Impuestos", i: "percent" }] : []), ...(d.hayImpuestos && d.hayContabilidad ? [{ k: "contabilidad", t: "Contabilidad", i: "scale" }] : []), { k: "contactos", t: "Contactos", i: "users" }, { k: "ajustes", t: "Ajustes", i: "gear" }].map(v => isMobile ? { k: v.k, t: v.t } : v);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ overflowX: "auto", maxWidth: "100%" }}><Seg size={isMobile ? "sm" : "md"} valor={vista} onChange={(k) => { setFoco(null); setVista(k); }} opciones={VISTAS} /></div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setGasto(gastoVacio())} style={C.btnGhost}><Icon n="receipt" s={17} />{isMobile ? "Gasto" : "Añadir gasto"}</button>
          <button onClick={() => nuevaFactura()} style={C.btnPrimary}><Icon n="plus" s={17} w={2.4} />{isMobile ? "Factura" : "Nueva factura"}</button>
        </div>
      </div>

      {!E && vista !== "ajustes" && (
        <section style={{ ...C.panel, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", borderColor: "color-mix(in srgb, var(--accent) 45%, var(--line))" }}>
          <Tile n="building" s={44} />
          <div style={{ flex: "1 1 260px" }}><div style={{ fontWeight: 740, fontSize: 16 }}>Antes de la primera factura: tus datos fiscales</div><div style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 2 }}>Razón social, NIF y dirección. Se piden una vez y salen solos en todas tus facturas.</div></div>
          <button onClick={() => setVista("ajustes")} style={C.btnPrimary}>Rellenar ahora</button>
        </section>)}

      {vista === "trimestre" && <Trimestre {...{ d, anio, tri, setAnio, setTri }} onVer={verFactura} onRecordar={setRecordar} onRecurrente={setRecurrente}
        onImpuestos={(k) => { setFoco(k || null); setVista("impuestos"); }} onGestoria={() => setGestoria({ anio, tri })} />}
      {vista === "impuestos" && <Impuestos key={`${anio}-${tri}`} {...{ d, anio, tri: tri || 1, setAnio, setTri, eventos, M, foco, busy, flash }} errorEventos={!!bruto?.error} recargarEventos={() => cargarEventos(anio)} onVer={verFactura}
        onDecidir={async (id, x) => { const r = await run(() => fdb.guardarDecision(id, x), "Evento revisado"); if (r) await cargar(); return r; }}
        onTrimestre={async (t) => { const r = await run(() => fdb.guardarTrimestre(t), "Guardado"); if (r) await cargar(); return r; }}
        onAjustes={async (x) => { const r = await run(() => fdb.guardarAjustes(x), "Guardado"); if (r) await cargar(); return r; }} onGestoria={() => setGestoria({ anio, tri: tri || 1 })} />}
      {vista === "presupuestos" && <Presupuestos d={d} onNuevo={() => nuevoPresupuesto()} onAbrir={setVerPres} />}
      {vista === "ventas" && (() => { const xs = porCorregir(d.registros), f = xs.length && d.facturas.find(z => z.id === xs[0].factura_id); return f ? <button onClick={() => setVer(f)} style={{ ...C.panel, display: "flex", alignItems: "center", gap: 10, textAlign: "left", cursor: "pointer", color: "var(--text)", fontSize: 14, borderColor: "color-mix(in srgb, var(--amber) 50%, var(--line))" }}><Icon n="alert" s={18} c="var(--amber)" /><span style={{ flex: 1, minWidth: 0 }}><b>{xs.length === 1 ? `Hacienda pide revisar la factura ${f.codigo}` : `Hacienda pide revisar ${xs.length} facturas`}</b><span style={{ display: "block", fontSize: 13, color: "var(--muted)" }}>{xs.length === 1 ? "Ábrela para ver el motivo y corregirlo." : `Empieza por la ${f.codigo}.`}</span></span></button> : null; })()}
      {vista === "ventas" && <Lista d={d} tipo="emitida" isMobile={isMobile} onNueva={() => nuevaFactura()} onAbrir={(f) => f.estado === "borrador" ? setEditor(f) : setVer(f)} />}
      {vista === "gastos" && <Lista d={d} tipo="recibida" isMobile={isMobile} onNueva={() => setGasto(gastoVacio())} onAbrir={(f) => setGasto(f)} />}
      {vista === "contabilidad" && <Contabilidad {...{ d, anio, setAnio, busy, flash }} anios={[...new Set([+hoyISO().slice(0, 4), anio, ...d.facturas.map(f => +String(f.fecha).slice(0, 4)), ...d.movimientos.map(m => +m.fecha.slice(0, 4))])].filter(Boolean).sort((a, b) => b - a)}
        eventos={evConta} errorEventos={errorConta} recargarEventos={() => aniosConta.forEach(a => { if (evs[a]?.error) cargarEventos(a); })} onVer={verFactura}
        onGuardar={async (a) => { const r = await run(() => fdb.guardarAsiento(a), "Guardado"); if (r) await cargar(); return r; }} onBorrar={async (id) => { const r = await run(() => fdb.borrarAsiento(id), "Asiento borrado"); if (r) await cargar(); return r; }} />}
      {vista === "banco" && <Banco d={d} busy={busy} flash={flash} onGasto={setGasto}
        onImportar={async (xs) => { const r = await run(() => fdb.importarMovimientos(xs), xs.length === 1 ? "1 movimiento importado" : `${xs.length} movimientos importados`); await cargar(); return r; }}
        onConciliar={async (id, ls, t) => { const r = await run(() => fdb.conciliar(id, ls, t), "Guardado"); await cargar(); return r; }}
        onBorrar={async (x) => { const r = await run(() => fdb.borrarMovimientos(x), x.id ? "Movimiento borrado" : "Importación quitada"); await cargar(); return r; }} />}
      {vista === "contactos" && <Contactos d={d} isMobile={isMobile} onAbrir={(c) => setContacto(c)} />}
      {vista === "ajustes" && <Drive estado={drive} recargar={cargarDrive} flash={flash} />}
      {vista === "ajustes" && E && d.hayVerifactu && <Verifactu estado={vf} poner={setVf} recargar={cargar} flash={flash} />}
      {vista === "ajustes" && <DatosFiscales E={E} vfActivo={!!vf?.activo} busy={busy} isMobile={isMobile} flash={flash}
        onGuardar={async (x) => { const r = await run(() => fdb.guardarEmisor(x), E ? "Datos fiscales guardados" : "Listo: ya puedes hacer facturas"); if (r) { await cargar(); if (!E) setVista("ventas"); } }} />}

      {editor && <Editor f={editor} vfActivo={!!vf?.activo} E={E} d={d} busy={busy} isMobile={isMobile} flash={flash}
        onCerrar={() => setEditor(null)}
        onNuevoContacto={(nombre, alGuardar) => setContacto({ tipo: "cliente", nombre, alGuardar })}
        onGuardar={async (x, silencio) => { const r = await run(() => x.presupuesto ? fdb.guardarPresupuesto(x) : fdb.guardarFactura(x), silencio ? null : x.presupuesto ? "Presupuesto guardado" : "Borrador guardado"); if (r) { await cargar(); return r; } return null; }}
        onListo={(r) => { setEditor(null); setVerPres(r); }}
        onBorrar={async (x) => { if (!await preguntar("¿Borrar este borrador?")) return; if (x.id && !(await run(() => fdb.borrarFactura(x), "Borrador borrado"))) return; setEditor(null); cargar(); }}
        onEmitir={async (x) => {
          if (!await permitir(x)) return;
          const g = await run(() => fdb.guardarFactura(x)); if (!g) return;
          const em = await run(() => fdb.emitir(g.id)); if (!em) { await cargar(); return; }
          // La factura ya está emitida aunque falle el PDF: se avisa y se puede volver a guardar desde la factura
          let pdfOk = true; try { await archivarPdf(em); } catch { pdfOk = false; }
          flash(pdfOk ? `Factura ${em.codigo} emitida` : `Factura ${em.codigo} emitida, pero no se ha podido guardar el PDF en el archivo. Ábrela y pulsa «Guardar PDF»`, pdfOk ? undefined : "warn");
          setEditor(null); await cargar(); setVer({ ...em }); sincronizar(); enviarHacienda();
        }} />}
      {ver && <VerFactura f={d.facturas.find(x => x.id === ver.id) || ver} d={d} E={E} busy={busy} isMobile={isMobile} flash={flash} onCerrar={() => setVer(null)}
        onCorregir={async (f, nombre, nif) => { const r = await run(() => fdb.corregirEnvio(f.id, nombre, nif), "Corrección preparada"); if (r) { await cargar(); enviarHacienda(); } return r; }}
        onArchivar={async (f) => { if (await run(() => archivarPdf(f), "PDF guardado en el archivo")) { cargar(); sincronizar(); } }}
        onRecordar={(f) => setRecordar(f)}
        onRepetir={d.hayRecurrentes ? (f) => { setVer(null); setRecurrente(nuevaRecurrente(f)); } : null}
        onPagada={async (f, v) => { if (d.conciliaciones.some(c => c.factura_id === f.id)) { flash("El cobro viene del banco: se cambia en Banco, en su movimiento", "warn"); return; } if (await run(() => fdb.marcarPagada(f, v), v ? "Marcada como cobrada" : "Marcada como pendiente")) cargar(); }}
        onDuplicar={(f) => { setVer(null); nuevaFactura({ contacto_id: f.contacto_id, contacto: f.contacto, lineas: f.lineas.map(l => ({ ...l, id: nuevoId() })), irpf_pct: f.irpf_pct, forma_pago: f.forma_pago, notas: f.notas, iva_motivo: f.iva_motivo, plantilla: f.plantilla }); }}
        onRectificar={(f) => { setVer(null); nuevaFactura({ rectificativa: true, rectifica_id: f.id, contacto_id: f.contacto_id, contacto: f.contacto, lineas: f.lineas.map(l => ({ ...l, id: nuevoId(), cantidad: -num(l.cantidad) })), irpf_pct: f.irpf_pct, motivo: "", iva_motivo: f.iva_motivo, plantilla: f.plantilla }); }} />}
      {gasto && <FormGasto g={gasto} d={d} busy={busy} onCerrar={() => setGasto(null)}
        onNuevoContacto={(nombre, alGuardar, extra) => setContacto({ tipo: "proveedor", nombre, ...extra, alGuardar })}
        onGuardar={async (x, archivo) => {
          const antes = d.facturas.find(z => z.id === x.id), rel = (z) => JSON.stringify([z.base, z.cuota_iva, z.iva_deducible, z.irpf_deducible, z.documento, z.regimen, z.modelo_retencion, z.irpf_pct, periodo(z)].map(v => typeof v === "object" ? v : String(v ?? "")));
          if ((!antes || rel(antes) !== rel({ ...antes, ...x, ...calcularGasto(x) })) && !await permitir(x, antes)) return;
          const r = await run(async () => { let g = await fdb.guardarFactura(x); if (archivo) { const ext = (archivo.name.split(".").pop() || "pdf").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5); const path = await fdb.subirArchivo(g, archivo, ext); g = await fdb.guardarFactura({ ...g, archivo_path: path }); } return g; }, x.id ? "Gasto actualizado" : "Gasto añadido");
          if (!r) return;
          // Gasto creado desde el banco: se empareja con su movimiento. Si no se puede, el gasto queda guardado igualmente
          if (x.movimiento && num(r.total) > 0) await run(() => fdb.conciliar(x.movimiento.id, [...x.movimiento.enlaces, { factura: r.id, importe: Math.min(num(r.total), x.movimiento.resto) }], null), "Gasto añadido y emparejado");
          setGasto(null); cargar(); sincronizar(); }}
        onBorrar={async (x) => { if (!await preguntar("¿Borrar este gasto y su archivo?") || !await permitir(x)) return; if (await run(() => fdb.borrarFactura(x), "Gasto borrado")) { setGasto(null); cargar(); sincronizar(); } }} />}
      {verPres && (() => { const p = d.presupuestos.find(x => x.id === verPres.id) || verPres, copia = { contacto_id: p.contacto_id, contacto: p.contacto, lineas: (p.lineas || []).map(l => ({ ...l, id: nuevoId() })), irpf_pct: p.irpf_pct, forma_pago: p.forma_pago, notas: p.notas, plantilla: p.plantilla }; return <VerPresupuesto p={p} {...{ d, E, busy, flash }} onCerrar={() => setVerPres(null)}
        onEditar={() => { setVerPres(null); setEditor({ ...p, presupuesto: true }); }} onDuplicar={() => { setVerPres(null); nuevoPresupuesto(copia); }}
        onEstado={async (x, e) => { if (await run(() => fdb.estadoPresupuesto(x.id, e), `Marcado como ${e}`)) cargar(); }}
        onFacturar={async (x) => { const id = await run(() => fdb.facturarPresupuesto(x.id), "Borrador de factura preparado"); if (!id) return; const y = await cargar(); setVerPres(null); setVista("ventas"); const f = y?.facturas.find(z => z.id === id); if (f) verFactura(f); }}
        onVerFactura={(f) => { setVerPres(null); verFactura(f); }} onBorrar={async (x) => { if (await run(() => fdb.borrarPresupuesto(x.id), "Presupuesto borrado")) { setVerPres(null); cargar(); } }} />; })()}
      {gestoria && <Gestoria d={d} {...gestoria} eventos={eventos} errorEventos={!!bruto?.error} flash={flash} onCerrar={() => { if (bruto?.error) setEvs(o => { const x = { ...o }; delete x[gestoria.anio]; return x; }); setGestoria(null); }} onAjustes={async (x) => { try { await fdb.guardarAjustes(x); cargar(); } catch {} }} />}
      {contacto && <FormContacto c={contacto} busy={busy} onCerrar={() => setContacto(null)}
        onGuardar={async (x) => { const r = await run(() => fdb.guardarContacto(x), x.id ? "Contacto actualizado" : "Contacto guardado"); if (r) { contacto.alGuardar?.(r); setContacto(null); cargar(); } }}
        onBorrar={async (x) => { if (await run(() => fdb.borrarContacto(x.id), "Contacto borrado")) { setContacto(null); cargar(); } }} />}
      {recordar && <Recordatorio f={recordar} d={d} E={E} onCerrar={() => setRecordar(null)}
        onEnviado={async (f) => { setRecordar(null); try { await fdb.marcarRecordada(f.id); cargar(); } catch {} }} />}
      {recurrente && <FormRecurrente r={recurrente} d={d} busy={busy} onCerrar={() => setRecurrente(null)}
        onGuardar={async (x) => { const r = await run(() => fdb.guardarRecurrente(x), x.id ? "Factura que se repite actualizada" : "Listo: se preparará sola cada periodo como borrador"); if (r) { setRecurrente(null); const y = await cargar(); if (y && x.activa !== false) { try { const n = await fdb.generarRecurrentes(); if (n > 0) { flash(`${n === 1 ? "1 borrador preparado" : `${n} borradores preparados`} ya`); cargar(); } } catch {} } } }}
        onBorrar={async (x) => { if (await run(() => fdb.borrarRecurrente(x.id), "Ya no se repite")) { setRecurrente(null); cargar(); } }} />}
    </div>
  );
}

// Plantilla recurrente a partir de una factura: el primer borrador, el día 1 del mes que viene (nunca en el pasado)
function nuevaRecurrente(f) {
  const [a, m] = hoyISO().split("-").map(Number), inicio = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
  return { nombre: `${f.contacto?.nombre || "Cliente"} · mensual`, activa: true, cada_meses: 1, inicio,
    contacto_id: f.contacto_id, contacto: f.contacto, lineas: (f.lineas || []).map(l => ({ concepto: l.concepto, cantidad: num(l.cantidad), precio: num(l.precio), descuento: num(l.descuento), iva: num(l.iva) })),
    irpf_pct: f.irpf_pct, forma_pago: f.forma_pago, notas: f.notas, plantilla: f.plantilla };
}

/* ---------------- Listas de ventas y gastos ---------------- */
function Lista({ d, tipo, isMobile, onNueva, onAbrir }) {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const todas = d.facturas.filter(f => f.tipo === tipo);
  const lista = todas.filter(f => {
    const [t] = estadoDe(f);
    if (filtro === "borrador" && t !== "Borrador") return false;
    if (filtro === "pendiente" && !["Pendiente", "Vencida", "Por pagar"].includes(t)) return false;
    if (filtro === "pagada" && !["Cobrada", "Pagada"].includes(t)) return false;
    const k = q.trim().toLowerCase(); if (!k) return true;
    return [f.codigo, f.num_proveedor, f.contacto?.nombre, f.contacto?.nif, f.categoria, String(f.total)].some(v => String(v || "").toLowerCase().includes(k));
  });
  const ops = tipo === "emitida" ? [{ k: "todas", t: "Todas" }, { k: "borrador", t: "Borradores" }, { k: "pendiente", t: "Pendientes" }, { k: "pagada", t: "Cobradas" }] : [{ k: "todas", t: "Todas" }, { k: "pendiente", t: "Por pagar" }, { k: "pagada", t: "Pagadas" }];
  return (
    <section style={C.panel}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 6 }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <span style={{ position: "absolute", left: 12, top: 12, color: "var(--muted)" }}><Icon n="search" s={17} /></span>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={tipo === "emitida" ? "Buscar por cliente, número, NIF…" : "Buscar por proveedor, nº, categoría…"} aria-label="Buscar" style={{ ...C.input, paddingLeft: 38 }} />
        </div>
        <div style={{ overflowX: "auto", maxWidth: "100%" }}><Seg size="sm" valor={filtro} onChange={setFiltro} opciones={ops} /></div>
      </div>
      {!todas.length ? (
        <div style={{ ...C.empty, marginTop: 10 }}>
          <div style={{ fontWeight: 680, color: "var(--text)", marginBottom: 6 }}>{tipo === "emitida" ? "Aún no has hecho ninguna factura" : "Aún no hay facturas de gastos"}</div>
          {tipo === "emitida" ? "Haz la primera en menos de un minuto: cliente, conceptos y listo." : "Sube la foto o el PDF de cada factura que te llegue: quedará ordenada para la gestoría."}
          <div style={{ marginTop: 12 }}><button onClick={onNueva} style={C.btnPrimary}><Icon n="plus" s={16} w={2.4} />{tipo === "emitida" ? "Nueva factura" : "Añadir gasto"}</button></div>
        </div>
      ) : lista.length ? lista.map(f => <FilaFactura key={f.id} f={f} onClick={() => onAbrir(f)} />) : <div style={{ ...C.empty, marginTop: 10 }}>Nada coincide con la búsqueda.</div>}
    </section>
  );
}

/* ---------------- Editor de factura (borrador) ---------------- */
function Editor({ f: inicial, E, d, vfActivo, busy, isMobile, flash, onCerrar, onGuardar, onBorrar, onEmitir, onNuevoContacto, onListo }) {
  const [f, setF] = useState(() => ({ ...inicial, lineas: (inicial.lineas || []).map(l => ({ id: l.id || nuevoId(), ...l, precio: l.precio === "" ? "" : String(l.precio ?? "").replace(".", ","), cantidad: String(l.cantidad ?? 1).replace(".", ","), descuento: l.descuento ? String(l.descuento).replace(".", ",") : "" })) }));
  const pres = !!inicial.presupuesto;
  const [confirmar, setConfirmar] = useState(false);
  const [otraFecha, setOtraFecha] = useState(!!inicial.fecha_operacion);
  const set = (k, v) => setF(o => ({ ...o, [k]: v }));
  const setL = (id, k, v) => setF(o => ({ ...o, lineas: o.lineas.map(l => l.id === id ? { ...l, [k]: v } : l) }));
  const limpio = () => ({ ...f, fecha_operacion: otraFecha ? f.fecha_operacion : null, lineas: f.lineas.filter(l => String(l.concepto).trim() || num(l.precio)).map(l => ({ id: l.id, concepto: String(l.concepto).trim(), cantidad: num(l.cantidad), precio: num(l.precio), descuento: num(l.descuento), iva: num(l.iva) })) });
  const hayExento = limpio().lineas.some(l => num(l.iva) === 0), pideMotivo = hayExento && !pres && d.hayVerifactu;
  // El motivo solo se guarda si la factura tiene algo sin IVA
  const paraGuardar = () => ({ ...limpio(), ...(d.hayVerifactu && !pres ? { iva_motivo: hayExento ? f.iva_motivo || null : null } : null) });
  const T = calcular(limpio().lineas, f.irpf_pct);
  const original = useRef(JSON.stringify(limpio()));
  const cambiado = JSON.stringify(limpio()) !== original.current;
  const rect = f.rectificativa ? d.facturas.find(x => x.id === f.rectifica_id) : null;
  const serie = f.rectificativa ? "R" : E?.serie || "F", anio = (f.fecha || hoyISO()).slice(0, 4);
  const siguiente = `${serie}${anio}-${String(d.facturas.filter(x => x.tipo === "emitida" && x.serie === serie && x.numero && String(x.fecha).startsWith(anio)).reduce((m, x) => Math.max(m, x.numero), 0) + 1).padStart(4, "0")}`;
  const faltas = [!f.contacto?.nombre && "el cliente", f.contacto?.nombre && !f.contacto?.nif && !pres && "el NIF del cliente", !limpio().lineas.length && "al menos una línea", f.rectificativa && !String(f.motivo || "").trim() && "el motivo de la rectificación", pideMotivo && !f.iva_motivo && "el motivo de la venta sin IVA", !pres && hayExento && (!pideMotivo || (f.iva_motivo && !motivo(f.iva_motivo)?.pdf)) && !String(f.notas || "").trim() && "la causa de la exención de IVA (en Notas)", vfActivo && !pres && !paisConocido(f.contacto?.pais) && "un país del cliente que exista en la lista (en Contactos)", !pres && f.fecha > hoyISO() && "una fecha que no sea futura"].filter(Boolean);
  const cerrar = async () => { if (cambiado && (f.contacto?.nombre || limpio().lineas.length)) { const r = await onGuardar(paraGuardar(), true); if (!r) return; flash("Guardado como borrador"); } onCerrar(); };
  const terminar = async () => { const r = await onGuardar(paraGuardar()); if (r) onListo(r); };
  const vistaPrevia = async () => { const { pdfFactura } = await import("./pdfFactura"); const doc = await pdfFactura({ ...paraGuardar(), estado: "borrador", rectifica_codigo: rect?.codigo }, E, { presupuesto: pres }); const u = URL.createObjectURL(doc.output("blob")); window.open(u, "_blank") || descargarBlob(doc.output("blob"), "borrador.pdf"); };
  const lab = (t) => <div style={C.label}>{t}</div>;

  const lineas = (
    <div>
      {!isMobile && <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 58px 96px 58px 74px 92px 34px", gap: 6, fontSize: 11.5, fontWeight: 680, color: "var(--muted)", padding: "0 2px 6px" }}>
        <span>Concepto</span><span>Cant.</span><span>Precio</span><span>Dto. %</span><span>IVA</span><span style={{ textAlign: "right" }}>Importe</span><span /></div>}
      {f.lineas.map((l, i) => isMobile ? (
        <div key={l.id} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 10, marginBottom: 8, background: "var(--surface2)" }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input value={l.concepto} onChange={e => setL(l.id, "concepto", e.target.value)} placeholder={`Concepto ${i + 1}`} aria-label={`Concepto ${i + 1}`} style={{ ...C.input, background: "var(--surface)" }} />
            <button onClick={() => set("lineas", f.lineas.filter(x => x.id !== l.id))} aria-label={`Quitar línea ${i + 1}`} style={{ ...C.btnSm, padding: "0 10px" }}><Icon n="trash" s={16} /></button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "0.8fr 1.2fr 1.2fr", gap: 6, marginTop: 6 }}>
            <input value={l.cantidad} inputMode="decimal" onChange={e => setL(l.id, "cantidad", e.target.value)} aria-label="Cantidad" placeholder="Cant." style={{ ...C.input, background: "var(--surface)" }} />
            <input value={l.precio} inputMode="decimal" onChange={e => setL(l.id, "precio", e.target.value)} aria-label="Precio sin IVA" placeholder="Precio €" style={{ ...C.input, background: "var(--surface)", fontWeight: 680 }} />
            <select value={l.iva} onChange={e => setL(l.id, "iva", +e.target.value)} aria-label="IVA" style={{ ...C.input, background: "var(--surface)" }}>{IVAS.map(v => <option key={v} value={v}>{v} % IVA</option>)}</select>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, fontSize: 13 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)" }}>Dto. <input value={l.descuento} inputMode="decimal" onChange={e => setL(l.id, "descuento", e.target.value)} aria-label="Descuento %" placeholder="0" style={{ ...C.input, width: 64, padding: "7px 8px", background: "var(--surface)" }} /> %</label>
            <b>{eur(baseLinea({ cantidad: num(l.cantidad), precio: num(l.precio), descuento: num(l.descuento) }))}</b>
          </div>
        </div>
      ) : (
        <div key={l.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 58px 96px 58px 74px 92px 34px", gap: 6, alignItems: "center", marginBottom: 6 }}>
          <input value={l.concepto} onChange={e => setL(l.id, "concepto", e.target.value)} placeholder={`Concepto ${i + 1}`} aria-label={`Concepto ${i + 1}`} style={C.input} />
          <input value={l.cantidad} inputMode="decimal" onChange={e => setL(l.id, "cantidad", e.target.value)} aria-label="Cantidad" style={{ ...C.input, textAlign: "right" }} />
          <input value={l.precio} inputMode="decimal" onChange={e => setL(l.id, "precio", e.target.value)} aria-label="Precio sin IVA" placeholder="0,00" style={{ ...C.input, textAlign: "right", fontWeight: 680 }} />
          <input value={l.descuento} inputMode="decimal" onChange={e => setL(l.id, "descuento", e.target.value)} aria-label="Descuento %" placeholder="0" style={{ ...C.input, textAlign: "right" }} />
          <select value={l.iva} onChange={e => setL(l.id, "iva", +e.target.value)} aria-label="IVA" style={{ ...C.input, padding: "11px 6px" }}>{IVAS.map(v => <option key={v} value={v}>{v} %</option>)}</select>
          <b style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{eur(baseLinea({ cantidad: num(l.cantidad), precio: num(l.precio), descuento: num(l.descuento) }))}</b>
          <button onClick={() => set("lineas", f.lineas.filter(x => x.id !== l.id))} aria-label={`Quitar línea ${i + 1}`} style={{ ...C.btnSm, padding: "8px", justifyContent: "center" }}><Icon n="x" s={15} /></button>
        </div>))}
      <button onClick={() => set("lineas", [...f.lineas, lineaVacia(Number(f.lineas.at(-1)?.iva ?? E?.iva_def ?? 21))])} style={{ ...C.btnGhost, width: "100%", borderStyle: "dashed", marginTop: 4 }}><Icon n="plus" s={16} w={2.4} />Añadir línea</button>
    </div>);

  const totales = (
    <div style={{ ...C.card, padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, padding: "3px 0" }}><span style={{ color: "var(--muted)" }}>Base imponible</span><b>{eur(T.base)}</b></div>
      {T.desglose.map(x => <div key={x.tipo} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, padding: "3px 0" }}><span style={{ color: "var(--muted)" }}>IVA {x.tipo} %</span><span>{eur(x.cuota)}</span></div>)}
      {num(f.irpf_pct) > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, padding: "3px 0" }}><span style={{ color: "var(--muted)" }}>Retención IRPF {num(f.irpf_pct)} %</span><span>− {eur(T.cuota_irpf)}</span></div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderTop: "1px solid var(--line)", marginTop: 8, paddingTop: 10 }}><b>Total</b><b style={{ fontSize: 26, letterSpacing: -.5 }}>{eur(T.total)}</b></div>
    </div>);

  return (<Capa>
    <div role="dialog" aria-label={pres ? "Presupuesto" : f.rectificativa ? "Factura rectificativa" : "Factura"} style={{ position: "fixed", inset: 0, zIndex: 90, background: "var(--bg)", display: "flex", flexDirection: "column" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 10, padding: "max(12px, env(safe-area-inset-top)) 16px 12px", borderBottom: "1px solid var(--line)", background: "var(--surface)" }}>
        <button onClick={cerrar} aria-label="Cerrar" style={{ ...C.btnSm, padding: "9px 11px" }}><Icon n="x" s={17} /></button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 740, fontSize: 17 }}>{pres ? (f.id ? `Presupuesto ${f.codigo}` : "Nuevo presupuesto") : f.rectificativa ? "Factura rectificativa" : f.id ? "Borrador de factura" : "Nueva factura"}</div>
          <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{pres ? "No cuenta en los impuestos" : `Al emitirla será la ${siguiente}`}{cambiado ? " · se guarda como borrador al cerrar" : ""}</div>
        </div>
        {!isMobile && <button onClick={vistaPrevia} style={C.btnGhost}><Icon n="eye" s={17} />Vista previa</button>}
      </header>
      <div style={{ flex: 1, overflow: "auto", WebkitOverflowScrolling: "touch" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: isMobile ? 14 : 24, display: "grid", gridTemplateColumns: isMobile ? "minmax(0,1fr)" : "minmax(0,1fr) 320px", gap: 20, alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            {rect && <div style={{ ...C.card, borderColor: "color-mix(in srgb, var(--amber) 50%, var(--line))" }}>
              <div style={{ fontWeight: 680 }}>Rectifica a la factura {rect.codigo} ({eur(rect.total)})</div>
              <div style={{ fontSize: 13, color: "var(--muted)", margin: "4px 0 10px" }}>Las cantidades van en negativo para anularla; cámbialas si solo corriges una parte.</div>
              <Field l="Motivo de la rectificación" mb={0}><input value={f.motivo || ""} maxLength={500} onChange={e => set("motivo", e.target.value)} placeholder="Ej.: error en el precio, devolución…" style={C.input} /></Field>
            </div>}
            <section style={C.panel}>{lab("Cliente")}<ElegirContacto d={d} tipo="cliente" valor={f.contacto} onElegir={(c) => setF(o => ({ ...o, contacto_id: c.id, contacto: fdb.fotoContacto(c) }))} onNuevo={onNuevoContacto} /></section>
            <section style={C.panel}>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 2 : 3},minmax(0,1fr))`, gap: 10 }}>
                <Field l="Fecha" mb={0}><input type="date" value={f.fecha} max={pres ? undefined : hoyISO()} onChange={e => setF(o => ({ ...o, fecha: e.target.value, vencimiento: o.vencimiento && E ? masDias(e.target.value, E.vencimiento_dias) : o.vencimiento }))} style={C.input} /></Field>
                <Field l={pres ? "Válido hasta" : "Vencimiento"} mb={0}><input type="date" value={(pres ? f.validez : f.vencimiento) || ""} onChange={e => set(pres ? "validez" : "vencimiento", e.target.value)} style={C.input} /></Field>
                <Field l="Forma de pago" mb={0}><select value={f.forma_pago || ""} onChange={e => set("forma_pago", e.target.value)} style={C.input}><option value="">—</option>{PAGOS.map(p => <option key={p}>{p}</option>)}</select></Field>
              </div>
              {!pres && <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 13.5, fontWeight: 640, cursor: "pointer" }}><input type="checkbox" checked={otraFecha} onChange={e => { setOtraFecha(e.target.checked); if (e.target.checked && !f.fecha_operacion) set("fecha_operacion", f.fecha); }} />El servicio se hizo otro día</label>}
              {otraFecha && <div style={{ maxWidth: 240, marginTop: 8 }}><Field l="Fecha de la operación" mb={0}><input type="date" value={f.fecha_operacion || ""} onChange={e => set("fecha_operacion", e.target.value)} style={C.input} /></Field></div>}
            </section>
            <section style={C.panel}>{isMobile && lab("Conceptos")}{lineas}
              {pideMotivo && <div style={{ marginTop: 14 }}><Field l="¿Por qué no lleva IVA?" mb={0}><select value={f.iva_motivo || ""} onChange={e => set("iva_motivo", e.target.value || null)} style={C.input}><option value="">Elige el motivo</option>{MOTIVOS.map(m => <option key={m.k} value={m.k}>{m.t}</option>)}</select>
                <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6, lineHeight: 1.5 }}>{f.iva_motivo ? motivo(f.iva_motivo)?.pdf ? `En la factura saldrá: «${motivo(f.iva_motivo).pdf}»` : "Escribe la causa exacta en Notas: saldrá en la factura." : "La ley obliga a indicarlo en la factura. Ante la duda, consulta con tu gestoría."}</div></Field></div>}</section>
            <section style={C.panel}>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "220px minmax(0,1fr)", gap: 12 }}>
                <Field l="Retención IRPF" mb={0}><select value={num(f.irpf_pct)} onChange={e => set("irpf_pct", +e.target.value)} style={C.input}>{IRPFS.map(v => <option key={v} value={v}>{v ? `${v} %` : "Sin retención"}</option>)}</select>
                  <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>Autónomos que facturan a empresas: 15 % (7 % los 3 primeros años).</div></Field>
                <Field l={hayExento && (!pideMotivo || (f.iva_motivo && !motivo(f.iva_motivo)?.pdf)) ? "Notas (indica la causa de la exención de IVA)" : "Notas para el cliente"} mb={0}><textarea value={f.notas || ""} maxLength={2000} rows={3} onChange={e => set("notas", e.target.value)} placeholder={hayExento ? "Ej.: Operación exenta de IVA según el art. 20.Uno.14º de la Ley 37/1992" : "Gracias por confiar en nosotros."} style={{ ...C.input, resize: "vertical", fontFamily: "inherit" }} /></Field>
              </div>
            </section>
            <section style={C.panel}>
              {lab("Plantilla")}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
                {PLANTILLAS.map(p => <button key={p.k} onClick={() => set("plantilla", p.k)} aria-pressed={(f.plantilla || E?.plantilla) === p.k} style={{ textAlign: "left", padding: 10, borderRadius: 12, cursor: "pointer", border: `2px solid ${(f.plantilla || E?.plantilla) === p.k ? "var(--accent)" : "var(--line)"}`, background: "var(--surface2)", color: "var(--text)" }}>
                  <MiniPlantilla k={p.k} color={E?.color} /><div style={{ fontWeight: 680, fontSize: 13.5, marginTop: 6 }}>{p.t}</div>{!isMobile && <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{p.sub}</div>}</button>)}
              </div>
            </section>
          </div>
          <aside style={{ position: isMobile ? "static" : "sticky", top: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            {totales}
            {faltas.length > 0 && <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>{pres ? "Falta" : "Para emitirla falta"}: {faltas.join(", ")}.</div>}
            {!isMobile && pres && <button onClick={terminar} disabled={busy || faltas.length > 0} style={{ ...C.btnPrimary, padding: "14px 18px", fontSize: 16, opacity: faltas.length ? .45 : 1 }}><Icon n="check" s={18} w={2.6} />Guardar presupuesto</button>}
            {!isMobile && !pres && <>
              <button onClick={() => setConfirmar(true)} disabled={busy || faltas.length > 0} style={{ ...C.btnPrimary, padding: "14px 18px", fontSize: 16, opacity: faltas.length ? .45 : 1 }}><Icon n="check" s={18} w={2.6} />Emitir factura</button>
              <button onClick={async () => { const r = await onGuardar(paraGuardar()); if (r) { original.current = JSON.stringify(limpio()); setF(o => ({ ...o, id: r.id })); } }} disabled={busy} style={C.btnGhost}>Guardar borrador</button>
              {f.id && <button onClick={() => onBorrar(f)} style={{ ...C.btnSm, color: "var(--red)", alignSelf: "flex-start" }}><Icon n="trash" s={15} />Borrar borrador</button>}
            </>}
          </aside>
        </div>
      </div>
      {isMobile && <footer style={{ display: "flex", gap: 8, padding: "10px 14px calc(10px + env(safe-area-inset-bottom))", borderTop: "1px solid var(--line)", background: "var(--surface)" }}>
        <button onClick={vistaPrevia} aria-label="Vista previa" style={{ ...C.btnGhost, padding: "12px" }}><Icon n="eye" s={18} /></button>
        {pres ? <button onClick={terminar} disabled={busy || faltas.length > 0} style={{ ...C.btnPrimary, flex: 1, opacity: faltas.length ? .45 : 1 }}>Guardar · {eur(T.total)}</button> : <>
        <button onClick={async () => { const r = await onGuardar(paraGuardar()); if (r) { original.current = JSON.stringify(limpio()); setF(o => ({ ...o, id: r.id })); } }} disabled={busy} style={{ ...C.btnGhost, flex: 1 }}>Guardar</button>
        <button onClick={() => setConfirmar(true)} disabled={busy || faltas.length > 0} style={{ ...C.btnPrimary, flex: 1.6, opacity: faltas.length ? .45 : 1 }}>Emitir · {eur(T.total)}</button>
        </>}
      </footer>}
      {confirmar && <Sheet title="Emitir factura" onClose={() => setConfirmar(false)} footer={<div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => setConfirmar(false)} style={{ ...C.btnGhost, flex: 1 }}>Revisar</button>
          <button onClick={async () => { setConfirmar(false); await onEmitir(paraGuardar()); }} disabled={busy} style={{ ...C.btnPrimary, flex: 1.5 }}>Emitir {siguiente}</button></div>}>
        <div style={{ fontSize: 15, lineHeight: 1.55 }}>
          <p style={{ marginTop: 0 }}>Se numerará como <b>{siguiente}</b> para <b>{f.contacto?.nombre}</b> por <b>{eur(T.total)}</b>.</p>
          <p>Una vez emitida <b>no se puede cambiar ni borrar</b> (lo exige la ley): si hay un error, se corrige con una factura rectificativa.</p>
          <p style={{ color: "var(--muted)", fontSize: 13.5, marginBottom: 0 }}>Se guarda el PDF en tu archivo de facturas, ordenado por año, trimestre y mes.</p>
        </div>
      </Sheet>}
    </div>
  </Capa>);
}

/* ---------------- Ver una factura emitida ---------------- */
function VerFactura({ f, d, E, busy, isMobile, flash, onCerrar, onCorregir, onPagada, onDuplicar, onRectificar, onArchivar, onRecordar, onRepetir }) {
  const [pdf, setPdf] = useState(false);
  const rect = d.facturas.find(x => x.id === f.rectifica_id);
  const rectificadaPor = d.facturas.filter(x => x.rectifica_id === f.id && x.estado !== "borrador");
  const [t, c] = estadoDe(f), reg = ultimosRegistros(d.registros.filter(r => r.factura_id === f.id))[f.id];
  const obtener = async () => {
    if (f.archivo_path) { try { return await fdb.bajarArchivo(f.archivo_path); } catch {} }
    const { pdfFactura } = await import("./pdfFactura"); return (await pdfFactura({ ...f, rectifica_codigo: rect?.codigo }, E)).output("blob");
  };
  const nombre = fdb.nombreArchivo(f);
  const accion = async (modo) => {
    setPdf(true);
    try {
      const blob = await obtener();
      if (modo === "compartir" && navigator.canShare) { const file = new File([blob], nombre, { type: "application/pdf" }); if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: `Factura ${f.codigo}` }); return; } }
      descargarBlob(blob, nombre);
    } catch (e) { if (e?.name !== "AbortError") flash("No se ha podido preparar el PDF", "warn"); } finally { setPdf(false); }
  };
  return (
    <Sheet title={`Factura ${f.codigo}`} onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button onClick={() => accion("descargar")} disabled={pdf} style={{ ...C.btnGhost, flex: "1 1 140px" }}><Icon n="download" s={17} />{pdf ? "Preparando…" : "Descargar PDF"}</button>
      <button onClick={() => accion("compartir")} disabled={pdf} style={{ ...C.btnPrimary, flex: "1 1 140px" }}><Icon n="share" s={17} />Enviar</button>
    </div>}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
        <div><div style={{ fontWeight: 740, fontSize: 17 }}>{f.contacto?.nombre}</div><div style={{ color: "var(--muted)", fontSize: 13 }}>NIF {f.contacto?.nif} · {fechaES(f.fecha)}{f.vencimiento ? ` · vence ${fechaES(f.vencimiento)}` : ""}</div></div>
        <Badge c={c}>{t}</Badge>
      </div>
      <div style={{ fontSize: 32, fontWeight: 740, letterSpacing: -.6, margin: "14px 0 6px" }}>{eur(f.total)}</div>
      <div style={{ fontSize: 13, color: "var(--muted)" }}>Base {eur(f.base)} · IVA {eur(f.cuota_iva)}{num(f.cuota_irpf) ? ` · IRPF −${eur(f.cuota_irpf)}` : ""}</div>
      {rect && <div style={{ ...C.tag, marginTop: 10 }}>Rectifica a {rect.codigo}{f.motivo ? ` · ${f.motivo}` : ""}</div>}
      {rectificadaPor.length > 0 && <div style={{ ...C.tag, marginTop: 10, color: "var(--amber)" }}>Rectificada por {rectificadaPor.map(x => x.codigo).join(", ")}</div>}
      {reg && <EstadoHacienda key={reg.id} f={f} r={reg} busy={busy} onCorregir={onCorregir} />}
      {!f.archivo_path && <div style={{ ...C.card, marginTop: 12, padding: 12, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", borderColor: "color-mix(in srgb, var(--amber) 50%, var(--line))" }}>
        <Icon n="alert" s={18} c="var(--amber)" />
        <span style={{ flex: "1 1 200px", fontSize: 13.5 }}><b>El PDF no está en tu archivo.</b> <span style={{ color: "var(--muted)" }}>Guárdalo para que vaya en el ZIP de la gestoría tal y como se emitió.</span></span>
        <button onClick={() => onArchivar(f)} disabled={busy} style={C.btnSm}><Icon n="upload" s={15} />Guardar PDF</button>
      </div>}
      {f.estado === "emitida" && f.recordada_en && <div style={{ ...C.tag, marginTop: 10 }}>Recordatorio enviado el {fechaES(f.recordada_en.slice(0, 10))}</div>}
      <div style={{ marginTop: 14 }}>
        {(f.lineas || []).map((l, i) => <div key={i} style={{ ...C.row, fontSize: 14 }}><span style={{ flex: 1, minWidth: 0 }}>{l.concepto || "—"}<span style={{ color: "var(--muted)" }}> · {String(l.cantidad).replace(".", ",")} × {eur(l.precio)}{num(l.descuento) ? ` −${l.descuento} %` : ""} · IVA {l.iva} %</span></span><b>{eur(baseLinea(l))}</b></div>)}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
        <button onClick={() => onPagada(f, f.estado !== "pagada")} disabled={busy} style={C.btnSm}><Icon n={f.estado === "pagada" ? "x" : "check"} s={15} />{f.estado === "pagada" ? "Marcar como pendiente" : "Marcar como cobrada"}</button>
        <button onClick={() => onDuplicar(f)} style={C.btnSm}><Icon n="copy" s={15} />Duplicar</button>
        {!f.rectificativa && <button onClick={() => onRectificar(f)} style={C.btnSm}><Icon n="edit" s={15} />Rectificar</button>}
        {f.estado === "emitida" && <button onClick={() => onRecordar(f)} style={C.btnSm}><Icon n="mail" s={15} />Recordar pago</button>}
        {!f.rectificativa && onRepetir && <button onClick={() => onRepetir(f)} style={C.btnSm}><Icon n="refresh" s={15} />Repetir</button>}
      </div>
      <details style={{ marginTop: 16, fontSize: 12, color: "var(--muted)" }}>
        <summary style={{ cursor: "pointer", fontWeight: 640 }}>Registro y huella</summary>
        <div style={{ marginTop: 8, wordBreak: "break-all", lineHeight: 1.5 }}>Registrada el {new Date(f.registrada_en).toLocaleString("es-ES")}<br />Huella: {f.huella}<br />Anterior: {f.huella_anterior || "— (primera factura)"}{reg?.csv && <><br />Justificante de Hacienda (CSV): {reg.csv}</>}</div>
      </details>
    </Sheet>
  );
}

/* ---------------- Recordatorio de cobro ---------------- */
function Recordatorio({ f, d, E, onCerrar, onEnviado }) {
  const ct = d.contactos.find(c => c.id === f.contacto_id) || {};
  const email = f.contacto?.email || ct.email || "", tel = ct.telefono || "";
  const inicial = textoRecordatorio(f, E || f.emisor || {}, hoyISO());
  const [asunto, setAsunto] = useState(inicial.asunto);
  const [cuerpo, setCuerpo] = useState(inicial.cuerpo);
  const abrir = (url) => { window.open(url, "_blank"); onEnviado(f); };
  return (
    <Sheet title="Recordar el pago" onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button onClick={() => abrir(`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`)} style={{ ...C.btnPrimary, flex: "1 1 140px" }}><Icon n="mail" s={17} />Correo</button>
      <button onClick={() => abrir(`https://wa.me/${telWa(tel)}?text=${encodeURIComponent(cuerpo)}`)} disabled={!tel} title={tel ? "" : "Este contacto no tiene teléfono"} style={{ ...C.btnGhost, flex: "1 1 140px", opacity: tel ? 1 : .45 }}><Icon n="whatsapp" s={17} />WhatsApp</button>
    </div>}>
      <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 12 }}>{f.codigo} · {f.contacto?.nombre} · <b style={{ color: "var(--text)" }}>{eur(f.total)}</b>{email ? ` · ${email}` : " · sin correo (podrás escribirlo en tu programa de correo)"}</div>
      <Field l="Asunto"><input value={asunto} onChange={e => setAsunto(e.target.value)} style={C.input} /></Field>
      <Field l="Mensaje" mb={0}><textarea value={cuerpo} onChange={e => setCuerpo(e.target.value)} rows={9} style={{ ...C.input, resize: "vertical", fontFamily: "inherit" }} /></Field>
      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>Se abre tu correo o WhatsApp con el mensaje listo. Para adjuntar el PDF, descárgalo desde la factura.</div>
    </Sheet>);
}

/* ---------------- Factura que se repite ---------------- */
function FormRecurrente({ r: inicial, d, busy, onCerrar, onGuardar, onBorrar }) {
  const [r, setR] = useState(() => ({ ...inicial, lineas: (inicial.lineas || []).map(l => ({ ...l, precio: String(l.precio ?? "").replace(".", ",") })) }));
  const set = (k, v) => setR(o => ({ ...o, [k]: v }));
  const limpio = () => ({ ...r, lineas: r.lineas.map(l => ({ ...l, precio: num(l.precio), cantidad: num(l.cantidad) || 1 })).filter(l => String(l.concepto || "").trim() || l.precio) });
  const T = calcular(limpio().lineas, r.irpf_pct);
  const listo = String(r.nombre || "").trim() && r.inicio && limpio().lineas.length;
  return (
    <Sheet title={r.id ? "Factura que se repite" : "Repetir esta factura"} onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      {r.id && <button onClick={() => onBorrar(r)} aria-label="Dejar de repetir" style={{ ...C.btnGhost, color: "var(--red)", padding: "11px 13px" }}><Icon n="trash" s={17} /></button>}
      <div style={{ flex: 1, fontWeight: 740, fontSize: 18 }}>{eur(T.total)}</div>
      <button onClick={() => onGuardar(limpio())} disabled={busy || !listo} style={{ ...C.btnPrimary, opacity: listo ? 1 : .45 }}>{r.id ? "Guardar" : "Repetir"}</button>
    </div>}>
      <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 12 }}>Para <b style={{ color: "var(--text)" }}>{r.contacto?.nombre}</b>. Cada periodo se prepara un <b>borrador</b> con fecha del día: lo revisas y lo emites tú.</div>
      <Field l="Nombre (solo para ti)"><input value={r.nombre || ""} maxLength={120} onChange={e => set("nombre", e.target.value)} style={C.input} /></Field>
      <Field l="Cada cuánto"><Seg full size="sm" valor={r.cada_meses} onChange={(v) => set("cada_meses", v)} opciones={[{ k: 1, t: "Mes" }, { k: 3, t: "Trimestre" }, { k: 6, t: "Semestre" }, { k: 12, t: "Año" }]} /></Field>
      <Field l={r.id ? "Empezó el" : "Primer borrador el"}><input type="date" value={r.inicio || ""} onChange={e => set("inicio", e.target.value)} disabled={!!r.id && r.generadas > 0} style={C.input} /></Field>
      <Field l="Conceptos">
        {r.lineas.map((l, i) => <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 110px", gap: 6, marginBottom: 6 }}>
          <input value={l.concepto || ""} onChange={e => setR(o => ({ ...o, lineas: o.lineas.map((x, j) => j === i ? { ...x, concepto: e.target.value } : x) }))} aria-label={`Concepto ${i + 1}`} style={C.input} />
          <input value={l.precio} inputMode="decimal" onChange={e => setR(o => ({ ...o, lineas: o.lineas.map((x, j) => j === i ? { ...x, precio: e.target.value } : x) }))} aria-label={`Precio ${i + 1}`} style={{ ...C.input, textAlign: "right", fontWeight: 680 }} />
        </div>)}
        <div style={{ fontSize: 12, color: "var(--muted)" }}>Escribe <b>{"{mes}"}</b> o <b>{"{año}"}</b> y se cambiará por el del periodo. Ej.: «Cuota de {"{mes}"} {"{año}"}».</div>
      </Field>
      {r.id && <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 640, cursor: "pointer" }}><input type="checkbox" checked={r.activa !== false} onChange={e => set("activa", e.target.checked)} />Activa (desmárcala para pausarla)</label>}
    </Sheet>);
}

/* ---------------- Contactos ---------------- */
function Contactos({ d, isMobile, onAbrir }) {
  const [q, setQ] = useState(""); const [tipo, setTipo] = useState("todos");
  const uso = useMemo(() => { const m = {}; d.facturas.forEach(f => { if (f.contacto_id && f.estado !== "borrador") m[f.contacto_id] = (m[f.contacto_id] || 0) + num(f.total); }); return m; }, [d.facturas]);
  const lista = d.contactos.filter(c => tipo === "todos" || c.tipo === tipo || c.tipo === "ambos").filter(c => !q.trim() || [c.nombre, c.nif, c.email, c.ciudad].some(v => String(v || "").toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <section style={C.panel}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 6 }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}><span style={{ position: "absolute", left: 12, top: 12, color: "var(--muted)" }}><Icon n="search" s={17} /></span><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre, NIF, correo…" aria-label="Buscar contactos" style={{ ...C.input, paddingLeft: 38 }} /></div>
        <Seg size="sm" valor={tipo} onChange={setTipo} opciones={[{ k: "todos", t: "Todos" }, { k: "cliente", t: "Clientes" }, { k: "proveedor", t: "Proveedores" }]} />
        <button onClick={() => onAbrir({ tipo: tipo === "proveedor" ? "proveedor" : "cliente" })} style={C.btnPrimary}><Icon n="plus" s={16} w={2.4} />{isMobile ? "Nuevo" : "Nuevo contacto"}</button>
      </div>
      {lista.length ? lista.map(c => <button key={c.id} onClick={() => onAbrir(c)} style={C.listBtn}>
        <Tile n={c.tipo === "proveedor" ? "store" : "user"} s={36} />
        <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.nombre}</b><span style={{ fontSize: 12.5, color: "var(--muted)" }}>{c.nif || "Sin NIF"}{c.ciudad ? ` · ${c.ciudad}` : ""} · {c.tipo === "ambos" ? "cliente y proveedor" : c.tipo}</span></span>
        {uso[c.id] ? <b style={{ fontVariantNumeric: "tabular-nums" }}>{eur(uso[c.id])}</b> : null}
      </button>) : <div style={{ ...C.empty, marginTop: 10 }}>{d.contactos.length ? "Nada coincide con la búsqueda." : "Tus clientes y proveedores aparecerán aquí. También se crean al hacer una factura."}</div>}
    </section>);
}
function FormContacto({ c: inicial, busy, onCerrar, onGuardar, onBorrar }) {
  const [c, setC] = useState({ pais: "España", ...inicial });
  const set = (k, v) => setC(o => ({ ...o, [k]: v }));
  const inp = (k, l, o = {}) => <Field l={l}><input value={c[k] || ""} onChange={e => set(k, o.up ? e.target.value.toUpperCase() : e.target.value)} maxLength={o.max || 160} inputMode={o.im} autoComplete="off" style={C.input} /></Field>;
  return (
    <Sheet title={c.id ? c.nombre : c.tipo === "proveedor" ? "Nuevo proveedor" : "Nuevo cliente"} onClose={onCerrar} footer={<div style={{ display: "flex", gap: 8 }}>
      {c.id && <button onClick={() => onBorrar(c)} aria-label="Borrar contacto" style={{ ...C.btnGhost, color: "var(--red)", padding: "11px 13px" }}><Icon n="trash" s={17} /></button>}
      <button onClick={() => onGuardar(c)} disabled={busy || !String(c.nombre || "").trim()} style={{ ...C.btnPrimary, flex: 1, opacity: String(c.nombre || "").trim() ? 1 : .45 }}>Guardar</button></div>}>
      <Field l="Tipo"><Seg full size="sm" valor={c.tipo || "cliente"} onChange={(v) => set("tipo", v)} opciones={[{ k: "cliente", t: "Cliente" }, { k: "proveedor", t: "Proveedor" }, { k: "ambos", t: "Los dos" }]} /></Field>
      {inp("nombre", "Nombre o razón social")}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{inp("nif", "NIF / CIF", { up: true, max: 20 })}{inp("telefono", "Teléfono", { im: "tel", max: 40 })}</div>
      {inp("email", "Correo", { im: "email" })}
      {inp("direccion", "Dirección", { max: 200 })}
      <div style={{ display: "grid", gridTemplateColumns: "100px 1fr", gap: 10 }}>{inp("cp", "C. P.", { im: "numeric", max: 10 })}{inp("ciudad", "Ciudad", { max: 80 })}</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{inp("provincia", "Provincia", { max: 80 })}<Field l="País"><input value={c.pais || ""} list="fac-paises" maxLength={60} autoComplete="off" onChange={e => set("pais", e.target.value)} style={C.input} /><datalist id="fac-paises">{PAISES.map(p => <option key={p} value={p} />)}</datalist></Field></div>
      <Field l="Notas" mb={0}><textarea value={c.notas || ""} maxLength={1000} rows={2} onChange={e => set("notas", e.target.value)} style={{ ...C.input, resize: "vertical", fontFamily: "inherit" }} /></Field>
    </Sheet>);
}

/* ---------------- Datos fiscales ---------------- */
function DatosFiscales({ E, vfActivo, busy, isMobile, flash, onGuardar }) {
  const [x, setX] = useState(() => ({ tipo: "sociedad", pais: "España", serie: "F", iva_def: 21, irpf_def: 0, vencimiento_dias: 30, plantilla: "clasica", color: "#ff5a3c", qr: false, ...(E || {}) }));
  const [subiendo, setSubiendo] = useState(false);
  const set = (k, v) => setX(o => ({ ...o, [k]: v }));
  const nifOk = /^[A-Z0-9]{8,12}$/.test(String(x.nif || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
  const listo = String(x.razon_social || "").trim().length >= 2 && nifOk && String(x.direccion || "").trim();
  const inp = (k, l, o = {}) => <Field l={l}><input value={x[k] ?? ""} onChange={e => set(k, o.up ? e.target.value.toUpperCase() : e.target.value)} maxLength={o.max || 160} inputMode={o.im} placeholder={o.ph} style={C.input} /></Field>;
  const subirLogo = async (file) => { if (!file) return; setSubiendo(true); try { set("logo_url", await webSubir("facturacion", "logo", file)); } catch { flash("No se ha podido subir el logo", "warn"); } finally { setSubiendo(false); } };
  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0,1fr) minmax(0,1fr)", gap: 14, alignItems: "start" }}>
      <section style={C.panel}>
        <div style={{ fontWeight: 740, fontSize: 16, marginBottom: 4 }}>{E ? "Tus datos fiscales" : "Tus datos fiscales (solo una vez)"}</div>
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>Salen en todas tus facturas. Si cambian, las facturas ya emitidas conservan los datos que tenían.</div>
        <Field l="Facturas como"><Seg full size="sm" valor={x.tipo} onChange={(v) => set("tipo", v)} opciones={[{ k: "sociedad", t: "Sociedad" }, { k: "autonomo", t: "Autónomo" }]} /></Field>
        {inp("razon_social", x.tipo === "autonomo" ? "Nombre y apellidos" : "Razón social", { ph: x.tipo === "autonomo" ? "Como en tu DNI" : "Ej.: Impakta Proyectos S.L." })}
        {inp("nombre_comercial", "Nombre comercial (opcional)")}
        <Field l="NIF / CIF"><input value={x.nif || ""} onChange={e => set("nif", e.target.value.toUpperCase())} maxLength={14} style={{ ...C.input, borderColor: x.nif && !nifOk ? "var(--red)" : "var(--line)" }} />{x.nif && !nifOk && <div style={{ fontSize: 12, color: "var(--red)", marginTop: 4 }}>Revisa el NIF: 9 letras y números, sin guiones.</div>}</Field>
        {inp("direccion", "Dirección fiscal", { max: 200 })}
        <div style={{ display: "grid", gridTemplateColumns: "100px 1fr", gap: 10 }}>{inp("cp", "C. P.", { im: "numeric", max: 10 })}{inp("ciudad", "Ciudad", { max: 80 })}</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{inp("provincia", "Provincia", { max: 80 })}{inp("pais", "País", { max: 60 })}</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{inp("email", "Correo", { im: "email" })}{inp("telefono", "Teléfono", { im: "tel", max: 40 })}</div>
        {inp("iban", "IBAN para cobrar (sale en la factura)", { up: true, max: 40, ph: "ES00 0000 0000 0000 0000 0000" })}
      </section>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <section style={C.panel}>
          <div style={{ fontWeight: 740, fontSize: 16, marginBottom: 12 }}>Aspecto de tus facturas</div>
          <Field l="Logo">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 120, height: 56, borderRadius: 10, border: "1px solid var(--line)", background: "#fff", display: "grid", placeItems: "center", overflow: "hidden" }}>{x.logo_url ? <img src={x.logo_url} alt="Logo" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : <span style={{ fontSize: 12, color: "#8a909c" }}>Sin logo</span>}</div>
              <label style={{ ...C.btnSm, cursor: "pointer" }}><Icon n="upload" s={15} />{subiendo ? "Subiendo…" : x.logo_url ? "Cambiar" : "Subir logo"}<input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={e => subirLogo(e.target.files?.[0])} style={{ display: "none" }} /></label>
              {x.logo_url && <button onClick={() => set("logo_url", null)} style={C.btnSm}>Quitar</button>}
            </div>
          </Field>
          <Field l="Color de marca"><div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {COLORES.map(co => <button key={co} onClick={() => set("color", co)} aria-label={`Color ${co}`} aria-pressed={x.color === co} style={{ width: 32, height: 32, borderRadius: 10, background: co, border: x.color === co ? "3px solid var(--text)" : "2px solid var(--line)", cursor: "pointer" }} />)}
            <input type="color" value={x.color} onChange={e => set("color", e.target.value)} aria-label="Otro color" style={{ width: 40, height: 34, border: "none", background: "transparent", cursor: "pointer" }} /></div></Field>
          <Field l="Plantilla por defecto"><div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
            {PLANTILLAS.map(p => <button key={p.k} onClick={() => set("plantilla", p.k)} aria-pressed={x.plantilla === p.k} style={{ textAlign: "left", padding: 8, borderRadius: 12, cursor: "pointer", border: `2px solid ${x.plantilla === p.k ? "var(--accent)" : "var(--line)"}`, background: "var(--surface2)", color: "var(--text)" }}><MiniPlantilla k={p.k} color={x.color} /><div style={{ fontWeight: 680, fontSize: 13, marginTop: 6 }}>{p.t}</div></button>)}
          </div></Field>
          <Field l="Pie de factura (opcional)" mb={0}><input value={x.pie || ""} maxLength={600} onChange={e => set("pie", e.target.value)} placeholder="Ej.: Inscrita en el Registro Mercantil de Albacete, tomo…" style={C.input} /></Field>
        </section>
        <section style={C.panel}>
          <div style={{ fontWeight: 740, fontSize: 16, marginBottom: 12 }}>Para ir más rápido</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 }}>
            <Field l="IVA habitual"><select value={x.iva_def} onChange={e => set("iva_def", +e.target.value)} style={C.input}>{IVAS.map(v => <option key={v} value={v}>{v} %</option>)}</select></Field>
            <Field l="IRPF habitual"><select value={x.irpf_def} onChange={e => set("irpf_def", +e.target.value)} style={C.input}>{IRPFS.map(v => <option key={v} value={v}>{v ? `${v} %` : "Sin retención"}</option>)}</select></Field>
            <Field l="Vencimiento (días)"><input value={x.vencimiento_dias} inputMode="numeric" onChange={e => set("vencimiento_dias", Math.min(365, parseInt(e.target.value.replace(/\D/g, "") || "0", 10)))} style={C.input} /></Field>
            <Field l="Serie"><input value={x.serie} maxLength={4} onChange={e => set("serie", e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} style={C.input} disabled={!!E} title={E ? "La serie no se cambia una vez empezada la numeración" : ""} /></Field>
          </div>
          {!vfActivo && <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13.5, cursor: "pointer" }}><input type="checkbox" checked={!!x.qr} onChange={e => set("qr", e.target.checked)} style={{ marginTop: 3 }} /><span><b>QR tributario en el PDF</b><br /><span style={{ color: "var(--muted)" }}>Déjalo desactivado de momento: el QR lleva a la web de la AEAT para comprobar la factura, pero sin VERI*FACTU activo las facturas no se envían a Hacienda, así que no la encontraría. Consúltalo con tu gestoría. Cada factura lleva igualmente su huella encadenada a la anterior.</span></span></label>}
        </section>
        <button onClick={() => onGuardar({ ...x, nif: String(x.nif || "").toUpperCase().replace(/[^A-Z0-9]/g, "") })} disabled={busy || !listo} style={{ ...C.btnPrimary, padding: "14px 18px", fontSize: 16, opacity: listo ? 1 : .45 }}>{E ? "Guardar cambios" : "Guardar y empezar a facturar"}</button>
      </div>
    </div>);
}
