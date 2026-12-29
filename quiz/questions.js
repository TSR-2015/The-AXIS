import extra from './extended.js';
import {randomInt} from 'node:crypto';

export function shuffle(array) {
  const result=[...array];
  for(let i=result.length-1;i>0;i--) {
    const j=randomInt(i+1);
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}

const facts = [
  ['Which planet orbits closest to the Sun?','Mercury','Venus','Earth','Mars','Mercury completes an orbit in about 88 Earth days.'],
  ['What is the hottest planet on average?','Venus','Mercury','Mars','Jupiter','A dense carbon dioxide atmosphere traps heat on Venus.'],
  ['Which planet has the Great Red Spot?','Jupiter','Saturn','Neptune','Mars','The spot is a long-lived storm on Jupiter.'],
  ['On which world is Olympus Mons?','Mars','Venus','Moon','Mercury','This enormous shield volcano rises above the Martian plains.'],
  ['Which planet has the moon Titan?','Saturn','Jupiter','Uranus','Neptune','Titan is the largest moon of Saturn.'],
  ['What fuels the Sun today?','Hydrogen fusion','Combustion','Fission','Tides','Fusion of hydrogen into helium releases energy in the core.'],
  ['What is the Sun’s visible surface called?','Photosphere','Corona','Core','Mantle','Most visible light escapes from the photosphere.'],
  ['Which moon orbits Mars?','Phobos','Io','Titan','Europa','Phobos and Deimos orbit Mars.'],
  ['Which pair brackets the main asteroid belt?','Mars and Jupiter','Venus and Earth','Jupiter and Saturn','Earth and Mars','Most known asteroids orbit between Mars and Jupiter.'],
  ['What is the largest object in the asteroid belt?','Ceres','Vesta','Eros','Pallas','Ceres is a dwarf planet.'],
  ['What was the first artificial satellite?','Sputnik 1','Voyager 1','Explorer 1','Apollo 8','Sputnik 1 entered Earth orbit in 1957.'],
  ['Which mission first landed humans on the Moon?','Apollo 11','Apollo 8','Gemini 4','Apollo 13','Armstrong and Aldrin landed in July 1969.'],
  ['Which instrument detects a transit using brightness?','Photometer','Altimeter','Seismometer','Magnetometer','A photometer measures the small dip when a planet crosses its star.'],
  ['What does a light-year measure?','Distance','Time','Mass','Brightness','It measures the distance light travels in a year.'],
  ['What is the main gas in the Martian atmosphere?','Carbon dioxide','Oxygen','Hydrogen','Nitrogen','Carbon dioxide makes up about 95 percent.'],
  ['Which planet rotates nearly on its side?','Uranus','Saturn','Jupiter','Mars','Its axial tilt is about 98 degrees.'],
  ['What causes lunar phases?','Changing view of the sunlit half','Earth’s shadow every night','Clouds','Lunar weather','The viewing geometry changes during a lunar orbit.'],
  ['Which planet is the largest?','Jupiter','Neptune','Earth','Saturn','Jupiter has a diameter about eleven times that of Earth.'],
  ['Where did Perseverance land?','Jezero crater','Gale crater','Caloris basin','Sea of Tranquility','Jezero preserves an ancient river delta.'],
  ['What was Ingenuity?','Mars helicopter','Lunar rover','Space telescope','Solar sail','It made powered controlled flights on Mars.'],
  ['What are Saturn’s rings mostly made of?','Water ice','Liquid iron','Hydrogen gas','Basalt lava','Countless icy particles orbit Saturn.'],
  ['Which world has the Caloris basin?','Mercury','Moon','Earth','Mars','An impact formed the enormous basin on Mercury.'],
  ['Which planet is farthest from the Sun?','Neptune','Uranus','Saturn','Jupiter','Neptune is the eighth planet.'],
  ['Which galaxy contains our solar system?','Milky Way','Andromeda','Triangulum','Whirlpool','The Sun lies in the Orion Spur.'],
  ['Which spacecraft closely studies the solar corona?','Parker Solar Probe','Cassini','Juno','Dawn','Parker flies through the Sun’s outer atmosphere.'],
  ['Which planet did Cassini orbit?','Saturn','Mars','Venus','Mercury','Cassini studied Saturn from orbit from 2004 to 2017.'],
  ['Which technique did DART demonstrate?','Kinetic impact','Solar sailing','Laser propulsion','Ion trapping','An impact changed the orbit of Dimorphos.'],
  ['What does a solar panel convert light into?','Electricity','Oxygen','Gravity','Propellant','Photovoltaic cells produce electric current.'],
  ['What keeps a satellite in a circular orbit?','Gravity providing inward acceleration','Air drag','Magnetic poles','Continuous upward thrust','The satellite continually falls around its planet.'],
  ['Which is a natural satellite of Earth?','Moon','ISS','Hubble','Sputnik 1','The Moon is Earth’s only permanent natural moon.'],
  ['Which planet does Europa orbit?','Jupiter','Neptune','Saturn','Uranus','Europa is one of four Galilean moons.'],
  ['Which mission returned samples of Bennu?','OSIRIS-REx','Juno','Viking 1','New Horizons','The sample capsule reached Earth in 2023.'],
  ['Which space telescope primarily observes infrared light?','Webb','Chandra','Fermi','TESS','Webb observes near and mid infrared wavelengths.'],
  ['How many regions must an AXIS rover sample?','Three','Two','Four','Five','Soil, sand and rock each count once.','src/missions/RoverRace.js'],
  ['Where does the AXIS rover finish after sampling?','Research hut','Launch pad','Crater rim','Solar array','Reach the hut with 15,000 points.','src/missions/RoverRace.js']
];
export const bank=facts.concat(extra).map(([text,key,b,c,d,explanation,source],i)=>({
  id:'space-'+i,type:'single',text,options:[key,b,c,d],answer:[key],explanation,
  source:source||'https://science.nasa.gov/',difficulty:i%3===0?'Standard':'Easy',
  category:'Space and missions',seconds:20,multiplier:1
}));

export function validate(q) {
  const {type,text,options=[],answer=[],explanation,seconds,multiplier=1,media='',tolerance=0}=q;
  const short=x=>typeof x==='string' && x.trim() && x.length<=300;
  const free=['typed','number'].includes(type);
  if(!['single','multiple','boolean','image','video','audio','order','typed','number','poll'].includes(type) ||
    !short(text)||!short(explanation)||!Array.isArray(options)||!Array.isArray(answer)||
    !Number.isInteger(seconds)||seconds<5||seconds>180||![1,2].includes(multiplier)||
    options.length>8||answer.length>8||!options.every(short)||!answer.every(short)||
    new Set(options).size!==options.length||new Set(answer).size!==answer.length||
    (!free && (options.length<2||answer.some(a=>!options.includes(a))))||
    (type!=='poll' && !answer.length)||
    (type==='order' && answer.length!==options.length)||
    (!['multiple','order','typed','poll'].includes(type)&&answer.length!==1)||
    (type==='number' && (!Number.isFinite(+answer[0])||!Number.isFinite(tolerance)||tolerance<0))||
    (['image','audio','video'].includes(type)&&(!short(media)||!/^https:\/\//.test(media)))) throw Error('Check question fields, answer and duration');
  return {type,text,options,answer,explanation,seconds,multiplier,media,tolerance};
}
