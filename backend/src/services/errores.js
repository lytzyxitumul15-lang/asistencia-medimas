// Error de negocio con código HTTP, compartido por solicitudes y correcciones
class ErrorSolicitud extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

module.exports = { ErrorSolicitud };
