// Funciones pequeñas sin pantalla: las usan los cálculos (y sus pruebas) y ui.jsx las vuelve a exportar.
export const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
export const isInvite = (s) => !!(s && (s.invite || /^invitacion/.test(s.pago || "")));
