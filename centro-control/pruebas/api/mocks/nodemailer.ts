// Sustituto de nodemailer: guarda los correos en globalThis.__correos.
// Si globalThis.__smtpFalla es true, simula un rechazo de credenciales.
const nodemailer = {
  createTransport() {
    return {
      async sendMail(m: any) {
        if ((globalThis as any).__smtpFalla) throw Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535 });
        ((globalThis as any).__correos ??= []).push(m);
        return { messageId: "prueba" };
      },
    };
  },
};
export default nodemailer;
export type Transporter = ReturnType<typeof nodemailer.createTransport>;
