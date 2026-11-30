// Solicitud de baja: el cliente dice por qué y qué quiere que pase (no se borra nada solo)
const MOTIVOS_BAJA = {
  caro: 'Es muy caro para mí',
  resultados: 'No me trajo más reseñas o clientes',
  poco_uso: 'Casi no lo uso',
  cerre: 'Cerré o vendí el negocio',
  otro_servicio: 'Me cambio a otro servicio',
  dificil: 'Es difícil de usar o configurar',
  prueba: 'Solo lo estaba probando',
  otro: 'Otro motivo',
};
const CUANDO_BAJA = {
  fin: 'Cuando termine lo que ya pagué',
  ya: 'Lo antes posible',
  pausa: 'Mejor pausarla un tiempo, sin perder mis datos',
};
module.exports = { MOTIVOS_BAJA, CUANDO_BAJA };
