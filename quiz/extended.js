// Shared distractors keep each set of related questions internally consistent.
const extra=[];
function set(source,choices,rows){
  for(const [text,index,explanation] of rows) {
    const key=choices[index];
    extra.push([text,key,...choices.filter(x=>x!==key),explanation,source]);
  }
}
set('https://science.nasa.gov/solar-system/planets/',['Mercury','Venus','Earth','Mars'],[
  ['Which rocky planet has the shortest year?',0,'Mercury circles the Sun in about 88 Earth days.'],
  ['Which of these planets spins retrograde?',1,'Venus rotates in the opposite direction to Earth.'],
  ['Which planet has a moon called Deimos?',3,'Deimos is the smaller of the two Martian moons.'],
  ['Which rocky planet has the largest diameter?',2,'Earth is slightly larger than Venus.'],
  ['Which world has a giant canyon system called Valles Marineris?',3,'The canyons stretch thousands of kilometres across Mars.'],
  ['Which world did MESSENGER orbit?',0,'MESSENGER became the first orbiter of Mercury in 2011.'],
  ['Which of these planets has a nitrogen-dominated atmosphere?',2,'Nitrogen makes up about 78 percent of dry air on Earth.'],
  ['Which planet did the Magellan mission map with radar?',1,'Radar penetrated the dense clouds of Venus.'],
  ['On which planet is a solar day called a sol in rover operations?',3,'A Martian sol lasts about 24 hours and 39 minutes.'],
  ['Which rocky planet has the smallest diameter?',0,'Mercury is about 4,880 kilometres across.']
]);
set('https://science.nasa.gov/solar-system/planets/',['Jupiter','Saturn','Uranus','Neptune'],[
  ['Which planet did Cassini orbit?',1,'Cassini explored the Saturn system from 2004 to 2017.'],
  ['Which planet has the shortest day?',0,'Jupiter rotates in just under ten hours.'],
  ['Which planet has the longest year?',3,'Neptune takes about 165 Earth years to orbit the Sun.'],
  ['Which planet was discovered by William Herschel?',2,'Herschel identified Uranus in 1781.'],
  ['Which planet has an average density below that of water?',1,'Saturn has a mean density of about 0.69 grams per cubic centimetre.'],
  ['Which planet does Triton orbit?',3,'Triton follows a retrograde orbit around Neptune.'],
  ['Which planet is the destination of the Juno orbiter?',0,'Juno entered orbit around Jupiter in 2016.'],
  ['Which giant planet has moons named Ariel and Miranda?',2,'Both belong to the Uranian system.'],
  ['Which planet has a persistent hexagonal pattern around its north pole?',1,'A jet stream on Saturn forms the hexagon.'],
  ['Which planet hosted the Great Dark Spot seen by Voyager 2 in 1989?',3,'The spacecraft imaged this storm during its Neptune flyby.']
]);
set('https://science.nasa.gov/jupiter/moons/',['Io','Europa','Ganymede','Callisto'],[
  ['Which moon is the largest in the solar system?',2,'Ganymede is larger in diameter than Mercury.'],
  ['Which of these moons is the most volcanically active?',0,'Tidal heating powers hundreds of volcanoes on Io.'],
  ['Which moon is the target of NASA’s Clipper mission?',1,'Europa Clipper studies the ocean world through repeated flybys.'],
  ['Which Galilean moon orbits farthest from Jupiter?',3,'Callisto is the outermost of the four large Galilean moons.'],
  ['Which moon has its own internally generated magnetic field?',2,'Galileo detected a magnetic field generated within Ganymede.']
]);
set('https://science.nasa.gov/moon/moon-phases/',['New moon','First quarter','Full moon','Last quarter'],[
  ['During which phase can a lunar eclipse occur?',2,'The Moon must be opposite the Sun in our sky to enter Earth’s shadow.'],
  ['During which phase can a solar eclipse occur?',0,'The Moon must pass between Earth and the Sun.'],
  ['Which phase follows a waxing crescent?',1,'The illuminated fraction grows to one half at first quarter.'],
  ['Which phase follows a waning gibbous?',3,'The illuminated fraction shrinks to one half at last quarter.'],
  ['Which phase rises near sunset?',2,'A full moon is opposite the Sun and rises as the Sun sets.']
]);
set('https://science.nasa.gov/sun/facts/',['Core','Photosphere','Corona','Convection zone'],[
  ['Where is most solar energy produced?',0,'The central temperature allows hydrogen nuclei to fuse.'],
  ['Which solar layer forms the halo visible in totality?',2,'The Moon hides the bright disk and reveals the outer atmosphere.'],
  ['In which layer do we see dark sunspots?',1,'Strong magnetic fields create cooler patches in the photosphere.'],
  ['In which solar zone does bulk motion carry heat toward the visible surface?',3,'Hot material rises and cooler material sinks.'],
  ['Which solar layer extends outward into the solar wind?',2,'Particles escape the hot outer solar atmosphere.']
]);
set('https://science.nasa.gov/mission/mars-2020-perseverance/',['Perseverance','Curiosity','Opportunity','Sojourner'],[
  ['Which rover first drove on Mars in 1997?',3,'Sojourner travelled with Mars Pathfinder.'],
  ['Which rover landed in Gale Crater?',1,'Curiosity landed at Gale in August 2012.'],
  ['Which rover carried Ingenuity to Mars?',0,'The helicopter rode beneath Perseverance.'],
  ['Which rover was the twin of Spirit?',2,'Spirit and Opportunity were the Mars Exploration Rovers.'],
  ['Which rover carried MOXIE to make oxygen on Mars?',0,'MOXIE extracted oxygen from Martian carbon dioxide.']
]);
set('https://science.nasa.gov/universe/stars/',['White dwarf','Neutron star','Red giant','Black hole'],[
  ['What compact remnant is the Sun expected to leave?',0,'The Sun lacks the mass needed for a core-collapse supernova.'],
  ['Which object has an event horizon?',3,'Inside the horizon even light cannot escape to the outside universe.'],
  ['A pulsar is a rotating example of which object?',1,'A spinning magnetized neutron star can sweep beams across Earth.'],
  ['Which stage will the Sun enter as its outer layers expand after core hydrogen runs out?',2,'The solar radius will grow dramatically during the red giant phase.'],
  ['Which object is typically Earth-sized and supported by electron degeneracy pressure?',0,'Quantum pressure supports a white dwarf against gravity.']
]);
set('https://science.nasa.gov/ems/',['Radio','Infrared','Visible light','X-rays'],[
  ['Which band has the shortest wavelengths among these choices?',3,'X-rays have much shorter wavelengths than visible light.'],
  ['Which band includes wavelengths near 550 nanometres?',2,'Human vision perceives this range as green.'],
  ['Which band includes radiation near 10 micrometres from warm surfaces?',1,'Objects near room temperature emit strongly in thermal infrared.'],
  ['Which band contains the 21-centimetre signal from neutral hydrogen?',0,'The hydrogen line is a radio signal near 1420 MHz.'],
  ['Which band does the Chandra observatory study?',3,'Chandra detects X-rays from hot gas and other energetic sources.']
]);
set('https://science.nasa.gov/solar-system/asteroids/',['Bennu','Vesta','Dimorphos','Itokawa'],[
  ['Which asteroid did Hayabusa sample on its first mission?',3,'The Japanese spacecraft returned grains from Itokawa in 2010.'],
  ['Which asteroid did Dawn orbit before reaching Ceres?',1,'Dawn studied Vesta in 2011 and 2012.'],
  ['Which asteroid moon was struck by DART?',2,'The impact shortened the orbit of Dimorphos around Didymos.'],
  ['Which asteroid supplied the NASA samples delivered to Utah in 2023?',0,'OSIRIS-REx returned material collected from Bennu.'],
  ['Which asteroid is associated with the enormous Rheasilvia impact basin?',1,'The basin dominates the south polar region of Vesta.']
]);
set('https://www.nasa.gov/history/apollo/',['Apollo 8','Apollo 11','Apollo 13','Apollo 17'],[
  ['Which crewed mission was first to orbit the Moon?',0,'Apollo 8 entered lunar orbit in December 1968.'],
  ['Which Apollo flight abandoned its landing after an oxygen tank failed?',2,'The crew used the lunar module as a lifeboat.'],
  ['Which was the last crewed lunar landing of the Apollo program?',3,'Apollo 17 landed in December 1972.'],
  ['Which mission used the lunar module Eagle?',1,'Eagle carried Armstrong and Aldrin to the Sea of Tranquility.'],
  ['Which flight carried geologist Harrison Schmitt to the lunar surface?',3,'Schmitt explored the Taurus-Littrow valley on Apollo 17.']
]);
set('https://science.nasa.gov/solar-system/facts/',['Astronomical unit','Light-year','Kilometre','Parsec'],[
  ['Which unit is approximately the mean Earth–Sun distance?',0,'An astronomical unit is about 150 million kilometres.'],
  ['Which unit is approximately 3.26 light-years?',3,'A parsec is defined using a parallax angle of one arcsecond.'],
  ['Which of these is exactly one thousand metres?',2,'The SI prefix kilo means one thousand.'],
  ['Which unit is approximately 9.46 trillion kilometres?',1,'Light travels this far in a Julian year in vacuum.'],
  ['Which of these units is the longest?',3,'One parsec spans more than three light-years or about 206,265 AU.']
]);
export default extra;
