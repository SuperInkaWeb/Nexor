import "server-only";
import nodemailer from "nodemailer";
import { NOMBRE_ROL, type RolUsuario } from "./permisos";

// Envío de correos por SMTP de Gmail.
//   SMTP_USUARIO  cuenta de Gmail que envía (ej. tu.correo@gmail.com)
//   SMTP_CLAVE    contraseña de aplicación de Google (16 letras), NO la clave normal
//   SMTP_REMITENTE (opcional) nombre visible, por defecto "Centro de Control"
// Si no están configuradas, la app sigue funcionando y ofrece copiar el enlace.

export type ResultadoCorreo = { enviado: true } | { enviado: false; motivo: string };

export function correoConfigurado() {
  return Boolean(process.env.SMTP_USUARIO && process.env.SMTP_CLAVE);
}

let transporte: ReturnType<typeof nodemailer.createTransport> | null = null;
function smtp() {
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PUERTO || 465),
      secure: true,
      auth: { user: process.env.SMTP_USUARIO, pass: (process.env.SMTP_CLAVE || "").replace(/\s+/g, "") },
    });
  }
  return transporte;
}

async function enviar(para: string, asunto: string, texto: string, html: string): Promise<ResultadoCorreo> {
  if (!correoConfigurado()) {
    return { enviado: false, motivo: "El envío automático de correos no está configurado" };
  }
  try {
    await smtp().sendMail({
      from: { name: process.env.SMTP_REMITENTE || "Centro de Control", address: process.env.SMTP_USUARIO! },
      to: para,
      subject: asunto,
      text: texto,
      html,
    });
    return { enviado: true };
  } catch (e) {
    const err = e as { code?: string; responseCode?: number; message?: string };
    console.error("[correo] fallo de envío", err.code, err.responseCode, err.message);
    const motivo =
      err.code === "EAUTH" || err.responseCode === 535
        ? "Gmail rechazó el usuario o la contraseña de aplicación"
        : "El servidor de correo no aceptó el mensaje";
    return { enviado: false, motivo };
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function plantilla(cuerpoHtml: string) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#eef3f9;font-family:Segoe UI,Arial,sans-serif;color:#0e2033">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #d9e2ec">
<tr><td style="background:#0f3a60;padding:20px 28px;color:#ffffff;font-size:18px;font-weight:700">
<span style="display:inline-block;width:8px;height:24px;vertical-align:middle;margin-right:10px;background:linear-gradient(#3d6bf5,#0fa9a3,#d99a2b);border-radius:4px"></span>Centro de Control</td></tr>
<tr><td style="padding:28px">${cuerpoHtml}</td></tr>
<tr><td style="padding:16px 28px;background:#f6f9fc;color:#5b6c80;font-size:12px">Bodegas de cadena de frío · Mensaje automático, no respondas a este correo.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function enviarInvitacion(d: {
  email: string; empresa: string; rol: RolUsuario; enlace: string; invita: string; expira: string;
}): Promise<ResultadoCorreo> {
  const rol = NOMBRE_ROL[d.rol];
  const vence = new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: "America/Bogota" }).format(new Date(d.expira));
  const asunto = `${d.invita} te invitó a ${d.empresa} · Centro de Control`;
  const texto = [
    "Hola,",
    "",
    `${d.invita} te invitó a la bodega ${d.empresa} en el Centro de Control, con el rol de ${rol}.`,
    "",
    `1. Abre este enlace: ${d.enlace}`,
    `2. Ingresa o crea tu cuenta usando exactamente este correo: ${d.email}`,
    "3. Si te llega un correo de verificación, confírmalo y vuelve a entrar.",
    "",
    `La invitación vence el ${vence}.`,
  ].join("\n");
  const html = plantilla(`
<p style="margin:0 0 6px;color:#1668e3;font-weight:600;font-size:13px">${esc(d.empresa)}</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25">Te invitaron al Centro de Control</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.5"><strong>${esc(d.invita)}</strong> te invitó a <strong>${esc(d.empresa)}</strong> con el rol de <strong>${esc(rol)}</strong>.</p>
<p style="margin:0 0 24px"><a href="${esc(d.enlace)}" style="display:inline-block;background:#1668e3;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">Aceptar invitación</a></p>
<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#334">Ingresa o crea tu cuenta usando exactamente este correo: <strong>${esc(d.email)}</strong>. Si te llega un mensaje de verificación, confírmalo y vuelve a entrar.</p>
<p style="margin:0;font-size:13px;color:#5b6c80">La invitación vence el ${esc(vence)}. Si el botón no funciona, copia este enlace:<br><a href="${esc(d.enlace)}" style="color:#1668e3;word-break:break-all">${esc(d.enlace)}</a></p>`);
  return enviar(d.email, asunto, texto, html);
}

export async function enviarPrueba(para: string, empresa: string): Promise<ResultadoCorreo> {
  return enviar(
    para,
    "Prueba de correo · Centro de Control",
    `El envío automático de invitaciones de ${empresa} funciona correctamente.`,
    plantilla(`<h1 style="margin:0 0 12px;font-size:20px">El correo funciona</h1>
<p style="margin:0;font-size:15px;line-height:1.5">El envío automático de invitaciones de <strong>${esc(empresa)}</strong> está configurado correctamente.</p>`),
  );
}
