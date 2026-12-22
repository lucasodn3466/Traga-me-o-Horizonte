// Estrelas: nome, ascensão reta (horas), declinação (graus), brilho (magnitude), mostrar nome.
const ESTRELAS = [
['Sirius',6.752,-16.716,-1.46,1],['Canopus',6.399,-52.696,-.74,1],['Alfa Centauri',14.660,-60.834,-.27,1],['Hadar',14.064,-60.373,.6],
['Achernar',1.629,-57.237,.46,1],['Betelgeuse',5.919,7.407,.5,1],['Rigel',5.242,-8.202,.13,1],['Bellatrix',5.419,6.350,1.6],
['Alnitak',5.679,-1.943,1.8],['Alnilam',5.604,-1.202,1.7],['Mintaka',5.533,-.299,2.2],['Saiph',5.796,-9.670,2.1],
['Prócion',7.655,5.225,.34,1],['Aldebarã',4.599,16.509,.86,1],['Capela',5.278,45.998,.08,1],['Castor',7.577,31.888,1.6],['Pólux',7.755,28.026,1.1,1],
['Elnath',5.438,28.608,1.65],['Fomalhaut',22.961,-29.622,1.16,1],['Deneb',20.690,45.280,1.25,1],['Vega',18.616,38.784,.03,1],['Altair',19.846,8.868,.77,1],
['Régulo',10.139,11.967,1.4,1],['Espiga',13.420,-11.161,1,1],['Arcturo',14.261,19.182,-.05,1],['Antares',16.490,-26.432,1,1],
['Acrux',12.443,-63.099,.8,1],['Mimosa',12.795,-59.689,1.25],['Gacrux',12.519,-57.113,1.6],['Pálida',12.252,-58.749,2.8],
['Adhara',6.977,-28.972,1.5],['Wezen',7.140,-26.393,1.8],['Aludra',7.402,-29.303,2.4],['Mirzam',6.378,-17.956,2],
['Hamal',2.120,23.462,2],['Mirach',1.162,35.621,2.1],['Alpheratz',.140,29.091,2.1],['Almach',2.065,42.330,2.1],['Algol',3.136,40.956,2.1],['Mirfak',3.405,49.861,1.8],
['Diphda',.726,-17.987,2],['Markab',23.079,15.205,2.5],['Scheat',23.063,28.083,2.4],['Algenib',.220,15.184,2.8],
['Caph',.153,59.150,2.3],['Schedar',.675,56.537,2.2],['Navi',.945,60.717,2.2],['Ruchbah',1.430,60.235,2.7],['Segin',1.907,63.670,3.4],
['Peacock',20.427,-56.735,1.9],['Alnair',22.137,-46.961,1.7],['Avior',8.375,-59.510,1.9],['Miaplacidus',9.220,-69.717,1.7],['Alphard',9.460,-8.659,2],['Denébola',11.818,14.572,2.1],['Shaula',17.560,-37.104,1.6],['Kaus',18.403,-34.385,1.8]];
const LINHAS = [['Betelgeuse','Bellatrix','Mintaka','Rigel','Saiph','Alnitak','Betelgeuse'],['Mintaka','Alnilam','Alnitak'],['Acrux','Gacrux'],['Mimosa','Pálida'],
['Mirzam','Sirius','Wezen','Aludra'],['Wezen','Adhara'],['Markab','Scheat','Alpheratz','Algenib','Markab'],['Alpheratz','Mirach','Almach'],['Caph','Schedar','Navi','Ruchbah','Segin'],['Castor','Pólux'],['Alfa Centauri','Hadar']];
const FUNDO = [['Plêiades',3.790,24.117],['Nebulosa de Órion',5.588,-5.391],['Galáxia de Andrômeda',.712,41.269],['Grande Nuvem de Magalhães',5.393,-69.756]];
const LOCAIS = { canion: { nome: 'Cânion do Poti', lat: -5.31, lon: -41.10 }, teresina: { nome: 'Teresina', lat: -5.09, lon: -42.80 } };
const DECLINACAO = -21.1; // norte magnético em relação ao verdadeiro nesta região, dez/2026 (modelo WMM2025)
