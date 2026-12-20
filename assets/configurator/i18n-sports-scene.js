/* Sports 3D scene viewer strings. Bulgarian is the active UI; English is fallback. */
(function(){
'use strict';
function put(lang,view){
  if(typeof I18N==='undefined'||!I18N[lang])return;
  I18N[lang].sports=Object.assign(I18N[lang].sports||{},{scene:{view:view}});
}
put('en',{
  perspective:'Perspective', top:'Top / Plan', fit:'Fit', dims:'Dims', night:'Night',
  safetyZones:'EN 1176', kids:'Kids', shuffle:'Try another arrangement',
  enOk:'EN 1176 · Safety zones: OK', enOverlap:'EN 1176 · Zone overlap ({n})', enOut:'EN 1176 · Outside boundary ({n})',
  surround:'Surroundings', surroundField:'Open field', surroundVillage:'Village', surroundSuburb:'Suburb', surroundCity:'City',
  fullscreen:'Fullscreen', exitFullscreen:'Exit fullscreen', rotate:'Rotate',
  tilt:'Tilt', raise:'Raise', lower:'Lower', reset:'Reset', grid:'Grid',
  sideTilt:'Side tilt', hint:'Drag to move · ring rotate · green raise · arrows slide · orange tilt · Space no snap · Del remove',
  gridSnap:'Grid 0.25 m', rotSnap:'15°', equipment:'Equipment', deselect:'Deselect',
  x:'X', z:'Z', elev:'Alt', rot:'Rot', tiltZ:'TiltZ', propHint:'Drag a ball to kick it · grab the racket and swing',
  resetAllPins:'Reset all pins'
});
put('bg',{
  perspective:'Перспектива', top:'Отгоре / План', fit:'Центрирай', dims:'Размери', night:'Нощ',
  safetyZones:'EN 1176', kids:'Деца', shuffle:'Друго разположение',
  enOk:'EN 1176 · Безопасни зони: OK', enOverlap:'EN 1176 · Пресичане на зони ({n})', enOut:'EN 1176 · Извън терена ({n})',
  surround:'Околност', surroundField:'Поле', surroundVillage:'Село', surroundSuburb:'Квартал', surroundCity:'Град',
  fullscreen:'Цял екран', exitFullscreen:'Изход от цял екран', rotate:'Завърти',
  tilt:'Наклон', raise:'Повдигни', lower:'Свали', reset:'Нулирай', grid:'Мрежа',
  sideTilt:'Страничен наклон', hint:'Влачи за преместване · пръстен завърти · зелено повдигни · стрелки плъзгай · оранжево наклони · Space без прилепване · Del премахване',
  gridSnap:'Мрежа 0,25 м', rotSnap:'15°', equipment:'Оборудване', deselect:'Отмени избора',
  x:'X', z:'Z', elev:'Вис.', rot:'Завърт.', tiltZ:'Страничен наклон', propHint:'Влачи топка, за да я ритнеш · хвани ракетата и замахни',
  resetAllPins:'Нулирай всички позиции'
});
})();
