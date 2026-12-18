// message está en español y se puede mostrar tal cual.
export class ErrorGrowB extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.name = 'ErrorGrowB';
    this.codigo = codigo;
  }
}
