// Nombre automático de un turno a partir de sus días (1 = lunes … 7 = domingo) y horas
const NOMBRES_DIA = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb', 7: 'Dom' };
const NOMBRES_DIA_LARGO = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

// "Lunes a viernes 8:00-17:00", "Fin de semana 10:00-20:00" o "Lun, Mié, Vie 8:00-12:00"
function nombreDeTurno(dias, entrada, salida) {
  const d = [...dias].sort((a, b) => a - b);
  const horas = `${Number(entrada.slice(0, 2))}:${entrada.slice(3)}-${Number(salida.slice(0, 2))}:${salida.slice(3)}`;
  const seguidos = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  let texto;
  if (d.length === 7) texto = 'Todos los días';
  else if (d.length === 2 && d[0] === 6 && d[1] === 7) texto = 'Fin de semana';
  else if (d.length === 1) texto = NOMBRES_DIA_LARGO[d[0]];
  else if (seguidos && d.length >= 3) texto = `${NOMBRES_DIA_LARGO[d[0]]} a ${NOMBRES_DIA_LARGO[d[d.length - 1]].toLowerCase()}`;
  else texto = d.map((x) => NOMBRES_DIA[x]).join(', ');
  return `${texto} ${horas}`;
}

module.exports = { nombreDeTurno };
