// ===================== PLANO DE LA SALA · 3D =====================
// La misma sala del plano, levantada con volumen real (three.js, se descarga solo al pulsar «3D»).
// Un dedo o el ratón giran; dos dedos o la rueda acercan y mueven. Solo se dibuja cuando algo cambia.
import React, { useEffect, useMemo, useRef } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TIPOS, normalizar, COLOR_ESTADO } from "./modelo";

const AZIMUT = -0.42, ELEVACION = 0.92;   // vista inicial: desde la entrada, un poco girada y desde arriba
const DETALLE = 30;   // píxeles por metro a partir de los que cabe el nombre del cliente
const ESTILO = ".p3-mesa{padding:1px 6px;font-size:11.5px}.p3-sub{display:none}.p3-cerca .p3-mesa{padding:3px 9px;font-size:13px}.p3-cerca .p3-sub{display:block}";
const corto = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + "…" : s || "");

/* ---------- Piezas (todo en metros; el origen de cada pieza es su centro, en el suelo) ---------- */
const mat = (color, op = {}) => new T.MeshStandardMaterial({ color, roughness: .72, metalness: .05, ...op });
const luz = (color, f = .5) => mat(color, { emissive: color, emissiveIntensity: f });
function caja(g, w, h, d, m, x = 0, y = 0, z = 0) { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; }
function cilindro(g, r, h, m, x = 0, y = 0, z = 0, r2 = r) { const o = new T.Mesh(new T.CylinderGeometry(r2, r, h, 28), m); o.position.set(x, y + h / 2, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; }
function suelo(g, w, d, color, opacity, y = .015) { const o = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); o.rotation.x = -Math.PI / 2; o.position.y = y; g.add(o); return o; }
function borde(g, w, d, color, y = .03) { const o = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(w, d)), new T.LineBasicMaterial({ color })); o.rotation.x = -Math.PI / 2; o.position.y = y; g.add(o); }

function mesa(g, e, color) {
  const { w, h: d } = e, tela = mat(new T.Color(color).multiplyScalar(.62)), tapa = luz(color, .35), oscuro = mat("#2a2d38");
  if (e.forma === "sofa" || e.forma === "palco") {
    const y = e.forma === "palco" ? .3 : 0, f = Math.min(.55, w * .24, d * .3);
    if (y) { caja(g, w + .5, y, d + .5, oscuro); }
    caja(g, w, .42, f, tela, 0, y, -d / 2 + f / 2); caja(g, w, .5, .16, tela, 0, y + .42, -d / 2 + .08);
    for (const s of [-1, 1]) { caja(g, f, .42, d - f, tela, s * (w / 2 - f / 2), y, f / 2); caja(g, .16, .5, d, tela, s * (w / 2 - .08), y + .42, 0); }
    caja(g, Math.max(.4, w - f * 2 - .5), .07, Math.max(.35, d - f - .55), tapa, 0, y + .42, f / 2 + .05); cilindro(g, .07, .42, oscuro, 0, y, f / 2 + .05);
    return y + 1;
  }
  const r = Math.min(w, d) / 2;
  if (e.forma === "cuadrada") caja(g, w * .62, .07, d * .62, tapa, 0, .7, 0);
  else { const t = cilindro(g, .62, .07, tapa, 0, .7, 0); t.scale.set(w / 2, 1, d / 2); }
  cilindro(g, .07, .7, oscuro); cilindro(g, r * .32, .04, oscuro);
  const n = e.forma === "cuadrada" ? 4 : Math.min(8, Math.max(4, Math.round(r * 6)));
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; cilindro(g, .19, .45, tela, Math.cos(a) * (w / 2 - .18), 0, Math.sin(a) * (d / 2 - .18)); }
  return .8;
}

function damero(w, d) {
  const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
  [["#1d3f86", 0, 0], ["#4b2a78", 32, 0], ["#4b2a78", 0, 32], ["#1d3f86", 32, 32]].forEach(([f, a, b]) => { x.fillStyle = f; x.fillRect(a, b, 32, 32); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.magFilter = T.NearestFilter; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(w / 2, d / 2); return t;
}

// Dibuja un elemento que no es mesa y devuelve la altura a la que va su nombre
function elemento(g, e) {
  const { w, h: d } = e, K = TIPOS[e.tipo], col = K.color || "#838aa0", alto = K.alto || 0, gris = mat("#4a5062"), oscuro = mat("#23262f");
  switch (e.tipo) {
    case "pista": { const o = caja(g, w, .06, d, new T.MeshStandardMaterial({ map: damero(w, d), roughness: .35, emissive: "#ffffff", emissiveMap: damero(w, d), emissiveIntensity: .35 })); o.castShadow = false; return .3; }
    case "zona": suelo(g, w, d, col, .16); borde(g, w, d, col); return .1;
    case "carpa": {
      const lx = w / 2 - .1, lz = d / 2 - .1, H = 3.2; for (const a of [-lx, lx]) for (const b of [-lz, lz]) cilindro(g, .08, H, gris, a, 0, b);
      const techo = new T.Mesh(new T.ConeGeometry(Math.SQRT1_2, 1.6, 4, 1, true), new T.MeshStandardMaterial({ color: col, transparent: true, opacity: .13, side: T.DoubleSide, depthWrite: false })); techo.geometry.rotateY(Math.PI / 4); techo.scale.set(w, 1, d); techo.position.y = H + .8; g.add(techo); borde(g, w, d, col, H); return .1; }
    case "escenario": caja(g, w, alto, d, mat("#2d2340")); suelo(g, w - .2, d - .2, col, .35, alto + .01); caja(g, w, .08, .08, luz(col, .9), 0, alto - .1, d / 2 + .02);
      for (const s of [-1, 1]) cilindro(g, .09, 3.4, gris, s * (w / 2 - .2), alto, -d / 2 + .25); caja(g, w - .2, .18, .18, gris, 0, alto + 3.3, -d / 2 + .25); return alto + .5;
    case "cabina": caja(g, w, alto, d * .45, oscuro, 0, 0, d * .2); caja(g, w, .07, d * .5, luz(col, .4), 0, alto, d * .2); for (const s of [-1, 1]) cilindro(g, Math.min(.24, w * .12), .06, gris, s * w * .27, alto + .07, d * .2); return alto + .5;
    case "altavoz": caja(g, w, alto, d, oscuro); for (const [y, r] of [[.5, .3], [1.15, .2]]) { const o = new T.Mesh(new T.CircleGeometry(Math.min(w * .42, r), 24), gris); o.position.set(0, y, d / 2 + .01); g.add(o); } return alto;
    case "pantalla": caja(g, w, alto, Math.max(.12, d), oscuro, 0, 1, 0); { const o = new T.Mesh(new T.PlaneGeometry(w - .15, alto - .15), new T.MeshBasicMaterial({ color: col, side: T.DoubleSide })); o.position.set(0, 1 + alto / 2, Math.max(.12, d) / 2 + .01); g.add(o); } for (const s of [-1, 1]) cilindro(g, .06, 1, gris, s * w * .35); return alto + 1;
    case "barra": case "taquilla": case "guardarropa": caja(g, w, alto, d, mat(new T.Color(col).multiplyScalar(.42))); caja(g, w + .12, .08, d + .12, luz(col, .3), 0, alto, 0); return alto + .3;
    case "aseos": { const t = .12, m = mat("#59607a"), H = 1.5; caja(g, w, H, t, m, 0, 0, -d / 2 + t / 2); for (const s of [-1, 1]) caja(g, t, H, d, m, s * (w / 2 - t / 2)); const a = w / 2 - .5; if (a > .1) for (const s of [-1, 1]) caja(g, a, H, t, m, s * (w / 2 - a / 2), 0, d / 2 - t / 2); suelo(g, w, d, col, .25); return .6; }
    case "entrada": case "salida": { const eje = w >= d, L = Math.max(w, d), m = mat(col), p = (s) => eje ? caja(g, .14, 2.1, .14, m, s * (L / 2 - .07)) : caja(g, .14, 2.1, .14, m, 0, 0, s * (L / 2 - .07)); p(-1); p(1); caja(g, eje ? L : .14, .16, eje ? .14 : L, luz(col, .5), 0, 2.1); suelo(g, w, Math.max(d, .3), col, .5); return 2.4; }
    case "escalera": { const n = Math.max(3, Math.round(d / .35)), H = Math.min(1.6, n * .17); for (let i = 0; i < n; i++) caja(g, w, H * (i + 1) / n, d / n, gris, 0, 0, d / 2 - d / n * (i + .5)); return H; }
    case "pared": case "columna": e.tipo === "columna" && caja(g, w + .12, .1, d + .12, gris); caja(g, w, 2.2, d, mat("#6b7288")); return 0;
    case "arbol": cilindro(g, .14, 1.1, mat("#6b4a2f")); { const o = new T.Mesh(new T.IcosahedronGeometry(1, 1), mat("#2f8f63", { flatShading: true })); o.scale.set(w / 2, 1, d / 2); o.position.y = 1.9; o.castShadow = true; g.add(o); } return 0;
    case "foodtruck": caja(g, w * .72, 1.9, d, mat(col), -w * .14, .35); caja(g, w * .26, 1.3, d * .92, mat("#d8dbe4"), w * .36, .35); caja(g, w * .5, .7, .06, luz("#ffe2b0", .5), -w * .14, 1.1, d / 2); for (const a of [-.32, .32]) for (const b of [-1, 1]) { const o = cilindro(g, .35, .2, oscuro, w * a, .25, b * d / 2); o.rotation.x = Math.PI / 2; } return 2.5;
    case "texto": return .1;
    default: caja(g, w, alto || .2, d, mat(col)); return alto;
  }
}

function soltar(o) { o.traverse(x => { x.geometry?.dispose(); for (const m of [].concat(x.material || [])) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } }); }

export default function Plano3D({ plano: p0, mesas = {}, modo = "ver", tema, seleccion = null, alTocar, altura, centrar = 0, onFallo }) {
  const plano = useMemo(() => normalizar(p0), [p0]);
  const caja3d = useRef(null), capa = useRef(null), M = useRef(null);
  const tocar = useRef(alTocar); tocar.current = alTocar;
  const publico = modo === "publico";

  // Motor: se crea una vez y se libera al salir
  useEffect(() => {
    const el = caja3d.current; let r;
    try { r = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" }); } catch { onFallo?.(); return; }
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    Object.assign(r.domElement.style, { position: "absolute", inset: "0", display: "block" }); r.domElement.setAttribute("aria-hidden", "true"); el.prepend(r.domElement);
    const escena = new T.Scene(), cam = new T.PerspectiveCamera(38, 1, .5, 2000), ctl = new OrbitControls(cam, el);
    Object.assign(ctl, { enableDamping: true, dampingFactor: .12, maxPolarAngle: 1.45, minPolarAngle: .05, zoomToCursor: true, screenSpacePanning: false });
    const m = M.current = { r, escena, cam, ctl, sala: null, etiquetas: [], movido: false, id: 0, anim: 0, W: 20, L: 14 };
    const v = new T.Vector3();
    m.pinta = () => { if (!m.id) m.id = requestAnimationFrame(cuadro); };
    const cuadro = () => {
      m.id = 0; if (ctl.update()) m.pinta();
      r.render(escena, cam);
      const w = el.clientWidth, h = el.clientHeight, puestas = [];
      const cerca = h / (2 * Math.tan(cam.fov * Math.PI / 360) * cam.position.distanceTo(ctl.target)) >= DETALLE;
      if (m.cerca !== cerca) { m.cerca = cerca; capa.current.classList.toggle("p3-cerca", cerca); }
      for (const t of m.etiquetas) {
        v.copy(t.pos).project(cam); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
        t.x = x; t.y = y;
        // Los nombres de adorno se esconden si taparían a otro; los de las mesas salen siempre
        const tapa = !t.mesa && puestas.some(q => Math.abs(q.x - x) < (q.w + t.el.offsetWidth) / 2 && Math.abs(q.y - y) < 22);
        t.el.style.visibility = v.z > 1 || tapa ? "hidden" : "visible";
        t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
        if (!tapa) puestas.push({ x, y, w: t.el.offsetWidth });
      }
    };
    const calcular = (az) => {
      const { W, L } = m, dir = new T.Vector3(Math.sin(az) * Math.cos(ELEVACION), Math.sin(ELEVACION), Math.cos(az) * Math.cos(ELEVACION));
      const esq = []; for (const x of [-W / 2, W / 2]) for (const z of [-L / 2, L / 2]) for (const y of [0, 1.2]) esq.push(new T.Vector3(x, y, z));
      const c = cam.clone(), centro = new T.Vector3(); let d = 0;
      for (let k = 0; k < 3; k++) {
        let a = 1, b = 1500;
        const mira = (q) => { c.position.copy(centro).addScaledVector(dir, q); c.lookAt(centro); c.updateMatrixWorld(); return esq.map(p => p.clone().project(c)); };
        for (let i = 0; i < 26; i++) { const q = (a + b) / 2; mira(q).every(p => p.z < 1 && Math.abs(p.x) < .93 && Math.abs(p.y) < .9) ? (b = q) : (a = q); }
        d = b; const ys = mira(d).map(p => p.y), xs = mira(d).map(p => p.x);
        const mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2, alto = Math.tan(c.fov * Math.PI / 360) * d;
        centro.addScaledVector(new T.Vector3().setFromMatrixColumn(c.matrixWorld, 0), mx * alto * c.aspect);
        const fondo = new T.Vector3(-dir.x, 0, -dir.z).normalize(); centro.addScaledVector(fondo, my * alto / Math.sin(ELEVACION));
      }
      return { centro, d, dir };
    };
    // Encuadre: la cámara se aleja lo justo para que entren las esquinas de la sala
    m.encuadrar = (suave) => {
      // En una pantalla alta, una sala ancha se mira desde un lado si así se ve bastante más grande
      const normal = calcular(AZIMUT), lado = cam.aspect < .8 ? calcular(-1.4) : null;
      const { centro, d, dir } = lado && lado.d < normal.d * .88 ? lado : normal;
      const hasta = centro.clone().addScaledVector(dir, d);
      ctl.minDistance = Math.min(4, d * .2); ctl.maxDistance = d * 1.6; cancelAnimationFrame(m.anim); m.movido = false;
      if (!suave || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { cam.position.copy(hasta); ctl.target.copy(centro); m.pinta(); return; }
      const p = cam.position.clone(), t = ctl.target.clone(), t0 = performance.now();
      const ir = (ahora) => { const k = Math.min(1, (ahora - t0) / 260), s = 1 - (1 - k) ** 3; cam.position.lerpVectors(p, hasta, s); ctl.target.lerpVectors(t, centro, s); m.pinta(); if (k < 1) m.anim = requestAnimationFrame(ir); };
      m.anim = requestAnimationFrame(ir);
    };
    // La sala no se puede perder de vista al moverla con dos dedos
    const limite = () => { ctl.target.x = T.MathUtils.clamp(ctl.target.x, -m.W / 2, m.W / 2); ctl.target.z = T.MathUtils.clamp(ctl.target.z, -m.L / 2, m.L / 2); ctl.target.y = 0; m.pinta(); };
    ctl.addEventListener("change", limite); ctl.addEventListener("start", () => { m.movido = true; cancelAnimationFrame(m.anim); });
    const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; r.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); if (!m.movido) m.encuadrar(); else m.pinta(); });
    ro.observe(el);
    // Tocar una mesa: por su dibujo o por su nombre (el más cercano al dedo)
    let ini = null; const rayo = new T.Raycaster();
    const baja = (e) => { ini = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; };
    const sube = (e) => {
      const a = ini; ini = null; if (!a || Math.hypot(e.clientX - a.x, e.clientY - a.y) > 8) return;
      const k = el.getBoundingClientRect(), x = e.clientX - k.left, y = e.clientY - k.top;
      let cual = m.etiquetas.filter(t => t.mesa && Math.abs(t.x - x) < Math.max(24, t.el.offsetWidth / 2) && Math.abs(t.y - y) < 24).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0]?.mesa;
      if (!cual) { rayo.setFromCamera(new T.Vector2(x / k.width * 2 - 1, 1 - y / k.height * 2), cam); let o = rayo.intersectObjects(m.sala?.children || [], true).find(z => !z.object.material.transparent)?.object; while (o && !o.userData.mesa) o = o.parent; cual = o?.userData.mesa; }
      if (cual) tocar.current?.(cual);
    };
    const vuelve = () => { r.shadowMap.needsUpdate = true; m.pinta(); };
    el.addEventListener("pointerdown", baja); el.addEventListener("pointerup", sube); r.domElement.addEventListener("webglcontextrestored", vuelve);
    return () => { cancelAnimationFrame(m.id); cancelAnimationFrame(m.anim); ro.disconnect(); el.removeEventListener("pointerdown", baja); el.removeEventListener("pointerup", sube); ctl.dispose(); if (m.sala) soltar(m.sala); r.dispose(); r.forceContextLoss(); r.domElement.remove(); M.current = null; };
  }, []);

  const clave = JSON.stringify([plano, mesas, seleccion, publico, tema]);   // la web refresca cada pocos segundos: sin cambios, no se toca nada
  // Sala: se vuelve a montar cuando cambia el plano o el estado de una mesa (la cámara no se mueve)
  useEffect(() => {
    const m = M.current; if (!m) return;
    const W = plano.ancho, L = plano.largo, sala = new T.Group(), otra = m.W !== W || m.L !== L || !m.sala;
    if (m.sala) { m.escena.remove(m.sala); soltar(m.sala); }
    capa.current.replaceChildren(); m.etiquetas = [];
    sala.add(new T.HemisphereLight("#dfe6ff", "#2a2433", 1.5));
    const sol = new T.DirectionalLight("#fff1e6", 2.1), R = Math.hypot(W, L) / 2 + 2; sol.position.set(-R * .6, R * 1.4, R * .5); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -.0006; sol.shadow.normalBias = .04;
    Object.assign(sol.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: .1, far: R * 4 }); sala.add(sol);
    const base = caja(sala, W, .3, L, mat("#20242f"), 0, -.3); base.castShadow = false;
    const muro = mat("#4d5468"); for (const s of [-1, 1]) { caja(sala, W + .4, .7, .2, muro, 0, -.3, s * (L / 2 + .1)); caja(sala, .2, .7, L, muro, s * (W / 2 + .1), -.3, 0); }
    const paso = Math.max(W, L) > 60 ? 5 : 1, puntos = [], z0 = .008;
    for (let x = -W / 2 + paso; x < W / 2 - .01; x += paso) puntos.push(x, z0, -L / 2, x, z0, L / 2); for (let z = -L / 2 + paso; z < L / 2 - .01; z += paso) puntos.push(-W / 2, z0, z, W / 2, z0, z);
    const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(puntos, 3)); sala.add(new T.LineSegments(geo, new T.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: .05 })));

    const nombrar = (e, y, texto, sub, color, info) => {
      const b = document.createElement(info ? "button" : "span");
      b.style.cssText = `position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;text-align:center;line-height:1.15;font-family:inherit;${info
        ? `border-radius:12px;font-weight:700;color:#fff;background:rgba(11,12,16,.86);border:1.5px solid ${color}` : "border:0;font-size:11.5px;font-weight:640;color:#d5d9e6;text-shadow:0 1px 3px #000"}`;
      b.textContent = texto; if (sub) { const s = document.createElement("span"); s.className = "p3-sub"; s.style.cssText = `font-size:10.5px;font-weight:600;color:${color}`; s.textContent = sub; b.append(s); }
      if (info) { b.className = "p3-mesa"; b.type = "button"; b.setAttribute("aria-label", info); b.addEventListener("click", (ev) => { if (ev.detail === 0) tocar.current?.(e); }); }
      capa.current.append(b); m.etiquetas.push({ el: b, mesa: info ? e : null, pos: new T.Vector3(e.x + e.w / 2 - W / 2, y, e.y + e.h / 2 - L / 2) });
    };
    for (const e of [...plano.elementos].sort((a, b) => (b.tipo === "mesa") - (a.tipo === "mesa"))) {
      const g = new T.Group(); g.position.set(e.x + e.w / 2 - W / 2, 0, e.y + e.h / 2 - L / 2); g.rotation.y = -(e.rot || 0) * Math.PI / 180; sala.add(g);
      if (e.tipo !== "mesa") { const y = elemento(g, e); if (e.texto || !["pared", "columna", "arbol", "altavoz"].includes(e.tipo)) nombrar(e, y, corto(e.texto || (e.tipo === "texto" ? "Texto" : TIPOS[e.tipo].t), 22)); continue; }
      const info = mesas[e.reservadoId], estado = info?.estado || "libre", libre = publico ? info?.libre === true : estado === "libre", elegida = seleccion === e.id;
      const color = elegida ? tema.acento : publico ? (libre ? tema.libre : tema.ocupada) : COLOR_ESTADO[estado] || COLOR_ESTADO.libre;
      const y = mesa(g, e, color), nombre = corto(info?.nombre || e.texto || "Mesa", 12);
      suelo(g, e.w + .7, e.h + .7, color, elegida ? .5 : .2, .02);
      if (!publico || libre) g.userData.mesa = e;
      const sub = publico ? (elegida ? "Tu elección" : libre ? "" : "Reservada") : estado === "libre" ? "" : corto(String(info?.cliente || "").split(" ")[0], 10);
      nombrar(e, y + .55, nombre, sub, color, `${nombre}: ${publico ? (libre ? "disponible" : "reservada") : { libre: "libre", pendiente: "pagando online", reservado: "reservada", llegado: "ha llegado", novino: "no vino" }[estado] || estado}`);
      if (publico && !libre) m.etiquetas[m.etiquetas.length - 1].el.disabled = true;
    }
    m.escena.add(sala); Object.assign(m, { sala, W, L }); m.r.shadowMap.needsUpdate = true;
    if (otra && caja3d.current.clientWidth) m.encuadrar(); else m.pinta();
  }, [clave]);
  useEffect(() => { if (centrar) M.current?.encuadrar(true); }, [centrar]);

  return <div ref={caja3d} role="group" aria-label="Plano de la sala en 3D" style={{ position: "relative", width: "100%", height: altura, overflow: "hidden", borderRadius: "inherit", touchAction: "none", cursor: "grab", background: `radial-gradient(120% 90% at 50% 20%, #1b1f2b, ${tema.fondo})` }}><style>{ESTILO}</style><div ref={capa} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} /></div>;
}
