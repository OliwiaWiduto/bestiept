import type { LibRecipe } from './library'
import type { Macros } from '../types'

// Busy babe: for people who hate cooking. Supermarket shortcuts you heat and put together
// (oven, air fryer, microwave, kettle), no hob, no real cooking. Plain food lots of people like,
// about 40g protein a main meal. Each has a photo of the finished dish at /photos/busy/<id>.webp.
// Nutrition per serving is worked out from the ingredients (scripts/check-foods.ts checks it).

const n = (kcal: number, protein: number, carbs: number, fat: number, fibre: number, sugar: number): Macros => ({ kcal, protein, carbs, fat, fibre, sugar })
const ROAST_TIP_EN = 'One roast chicken covers a few meals. Keep the rest covered in the fridge and eat it within 2 days.'
const ROAST_TIP_PL = 'Jeden pieczony kurczak wystarczy na kilka posiłków. Resztę trzymaj przykrytą w lodówce i zjedz w ciągu 2 dni.'

export const BUSY_BABE: LibRecipe[] = [
  {
    id: 'bb-goujon-wrap', collection: 'busy', category: 'lunch', servings: 1, minutes: 20, handsOn: 3, feel: 'savoury', nutrition: n(478, 39, 42, 16, 9, 5),
    en: {
      title: 'Peri-peri chicken goujon wrap',
      ingredients: ['120g breaded chicken breast goujons', '1 high-protein wrap', '30g iceberg lettuce', '1 tbsp peri-peri sauce', '3 tbsp 0% Greek yogurt'],
      steps: ['Cook the goujons in the oven or air fryer as the pack says, until piping hot all the way through.', 'Warm the wrap in the microwave for 10 seconds.', 'Shred the lettuce onto the wrap, add the goujons, then the peri-peri sauce and yogurt.', 'Fold in the ends, roll it up tightly and cut it in half.'],
      equipment: ['Oven or air fryer', 'Microwave'],
    },
    pl: {
      title: 'Wrap z panierowanym kurczakiem peri-peri',
      ingredients: ['120g panierowanych polędwiczek z kurczaka', '1 tortilla proteinowa', '30g sałaty lodowej', '1 łyżka sosu peri-peri', '3 łyżki jogurtu greckiego 0%'],
      steps: ['Upiecz polędwiczki w piekarniku albo frytkownicy beztłuszczowej według opakowania, aż będą gorące w środku.', 'Podgrzej tortillę w mikrofali przez 10 sekund.', 'Poszatkuj sałatę na tortillę, dodaj kurczaka, a potem sos peri-peri i jogurt.', 'Zawiń boki, ciasno zroluj i przekrój na pół.'],
      equipment: ['Piekarnik lub frytkownica beztłuszczowa', 'Mikrofalówka'],
    },
  },
  {
    id: 'bb-fish-finger-sandwich', collection: 'busy', category: 'lunch', servings: 1, minutes: 20, handsOn: 3, feel: 'savoury', nutrition: n(484, 40, 47, 15, 9, 9),
    en: {
      title: 'Fish finger sandwich with pink sauce',
      ingredients: ['4 chunky cod fish fingers', '80g high-protein bread', '4 tbsp 0% Greek yogurt', '1 tbsp ketchup', '20g lettuce'],
      steps: ['Cook the fish fingers in the oven or air fryer as the pack says, until piping hot.', 'Mix the yogurt and ketchup to make the pink sauce.', 'Spread the sauce on both slices of bread, add the lettuce and fish fingers, and close the sandwich.', 'Cut it in half and eat it while the fish fingers are hot.'],
      equipment: ['Oven or air fryer', 'Bowl'],
    },
    pl: {
      title: 'Kanapka z paluszkami rybnymi i różowym sosem',
      ingredients: ['4 paluszki rybne z dorsza', '80g chleba proteinowego', '4 łyżki jogurtu greckiego 0%', '1 łyżka ketchupu', '20g sałaty'],
      steps: ['Upiecz paluszki w piekarniku albo frytkownicy beztłuszczowej według opakowania, aż będą gorące w środku.', 'Wymieszaj jogurt z ketchupem na różowy sos.', 'Posmaruj sosem obie kromki, dodaj sałatę i paluszki, i złóż kanapkę.', 'Przekrój na pół i zjedz, póki paluszki są gorące.'],
      equipment: ['Piekarnik lub frytkownica beztłuszczowa', 'Miska'],
    },
  },
  {
    id: 'bb-beans-jacket', collection: 'busy', category: 'dinner', servings: 1, minutes: 12, handsOn: 3, feel: 'savoury', nutrition: n(442, 40, 54, 7, 11, 7),
    en: {
      title: 'Cheesy beans and chicken jacket potato',
      ingredients: ['1 medium potato', '200g reduced-sugar baked beans', '60g roast chicken', '30g reduced-fat cheddar'],
      steps: ['Prick the potato all over with a fork and microwave it for 8–10 minutes, turning halfway, until soft in the middle.', 'Pull the chicken off a shop-bought roast chicken, leave the skin, and tear it into strips. Stir it into the beans in a bowl.', 'Cover and microwave the beans for 1½–2 minutes, stirring halfway, until piping hot.', 'Split the potato open, pour over the beans and top with the cheddar.', ROAST_TIP_EN],
      equipment: ['Microwave', 'Bowl'],
    },
    pl: {
      title: 'Ziemniak z mikrofali z fasolką, kurczakiem i serem',
      ingredients: ['1 średni ziemniak', '200g fasolki w sosie pomidorowym (mniej cukru)', '60g pieczonego kurczaka', '30g sera cheddar light'],
      steps: ['Ponakłuwaj ziemniaka widelcem i piecz w mikrofali 8–10 minut, w połowie obracając, aż będzie miękki w środku.', 'Zdejmij mięso z kupionego pieczonego kurczaka, bez skóry, i porwij na paski. Wymieszaj z fasolką w miseczce.', 'Przykryj i podgrzej fasolkę w mikrofali 1½–2 minuty, w połowie mieszając, aż będzie gorąca.', 'Przekrój ziemniaka, polej fasolką i posyp serem.', ROAST_TIP_PL],
      equipment: ['Mikrofalówka', 'Miska'],
    },
  },
  {
    id: 'bb-quesadilla', collection: 'busy', category: 'lunch', servings: 1, minutes: 12, handsOn: 4, feel: 'savoury', nutrition: n(456, 49, 33, 12, 11, 5),
    en: {
      title: 'Chicken and bean quesadilla',
      ingredients: ['1 high-protein wrap', '80g roast chicken', '45g black beans', '15g sweetcorn', '30g grated mozzarella', '3 tbsp mild salsa', '2 tbsp 0% Greek yogurt'],
      steps: ['Heat the oven to 200°C (180°C fan).', 'Pull the chicken off a shop-bought roast chicken, leave the skin, and tear it into strips. Drain and rinse the beans.', 'Spread 1 tbsp of the salsa over one half of the wrap. Top with the chicken, beans, sweetcorn and mozzarella, then fold it over.', 'Bake on a tray for 6–8 minutes until crisp and the cheese has melted (a toastie maker works too).', 'Cut into triangles and dip into the rest of the salsa and the yogurt.', ROAST_TIP_EN],
      equipment: ['Oven', 'Baking tray'],
    },
    pl: {
      title: 'Quesadilla z kurczakiem i fasolą',
      ingredients: ['1 tortilla proteinowa', '80g pieczonego kurczaka', '45g czarnej fasoli', '15g kukurydzy', '30g startej mozzarelli', '3 łyżki łagodnej salsy', '2 łyżki jogurtu greckiego 0%'],
      steps: ['Rozgrzej piekarnik do 200°C (180°C z termoobiegiem).', 'Zdejmij mięso z kupionego pieczonego kurczaka, bez skóry, i porwij na paski. Odcedź i przepłucz fasolę.', 'Rozsmaruj 1 łyżkę salsy na połowie tortilli. Dodaj kurczaka, fasolę, kukurydzę i mozzarellę, a potem złóż na pół.', 'Piecz na blasze 6–8 minut, aż będzie chrupiąca, a ser się roztopi (opiekacz też się sprawdzi).', 'Pokrój w trójkąty i maczaj w reszcie salsy i jogurcie.', ROAST_TIP_PL],
      equipment: ['Piekarnik', 'Blacha'],
    },
  },
  {
    id: 'bb-tortilla-pizza', collection: 'busy', category: 'dinner', servings: 1, minutes: 12, handsOn: 3, feel: 'savoury', nutrition: n(382, 46, 23, 11, 8, 4),
    en: {
      title: 'Chicken and cheese tortilla pizza',
      ingredients: ['1 high-protein wrap', '2 tbsp pizza sauce', '80g cooked chicken breast pieces', '50g light mozzarella'],
      steps: ['Heat the oven to 200°C (180°C fan).', 'Put the wrap on a baking tray and spread the pizza sauce almost to the edges.', 'Scatter over the chicken and tear over the mozzarella.', 'Bake for 6–8 minutes until the edges are crisp and the cheese is bubbling. Cut into 4.'],
      equipment: ['Oven', 'Baking tray'],
    },
    pl: {
      title: 'Pizza na tortilli z kurczakiem i serem',
      ingredients: ['1 tortilla proteinowa', '2 łyżki sosu do pizzy', '80g gotowanego kurczaka', '50g mozzarelli light'],
      steps: ['Rozgrzej piekarnik do 200°C (180°C z termoobiegiem).', 'Połóż tortillę na blasze i rozsmaruj sos prawie do brzegów.', 'Rozłóż kurczaka i porwaną mozzarellę.', 'Piecz 6–8 minut, aż brzegi będą chrupiące, a ser zacznie bulgotać. Pokrój na 4 części.'],
      equipment: ['Piekarnik', 'Blacha'],
    },
  },
  {
    id: 'bb-yogurt-berries', collection: 'busy', category: 'breakfast', servings: 1, minutes: 2, handsOn: 2, feel: 'sweet', nutrition: n(170, 21, 20, 1, 3, 16),
    en: {
      title: 'Strawberry protein yogurt and berries',
      ingredients: ['200g strawberry high-protein yogurt', '80g mixed berries'],
      steps: ['Spoon the yogurt into a bowl.', 'Top with the berries.'],
      equipment: ['Bowl'],
    },
    pl: {
      title: 'Truskawkowy jogurt proteinowy z owocami',
      ingredients: ['200g truskawkowego jogurtu proteinowego', '80g owoców leśnych'],
      steps: ['Przełóż jogurt do miseczki.', 'Dodaj owoce.'],
      equipment: ['Miska'],
    },
  },
  {
    id: 'bb-salmon-rice-bowl', collection: 'busy', category: 'dinner', servings: 1, minutes: 5, handsOn: 4, feel: 'savoury', nutrition: n(567, 40, 58, 20, 7, 13),
    en: {
      title: 'Hot-smoked salmon rice bowl',
      ingredients: ['125g microwave rice', '100g hot-smoked salmon', '100g frozen edamame', '75g cucumber', '1 tbsp soy sauce', '1 tbsp sweet chilli sauce'],
      steps: ['Put the edamame in a bowl with a splash of water, cover and microwave for 2–3 minutes until hot. Drain.', 'Heat the rice as the pouch says and tip half into a bowl. Keep the other half in the fridge and eat it within a day.', 'Slice the cucumber. Flake the salmon over the rice, leaving the skin, and add the edamame and cucumber.', 'Drizzle with the soy and sweet chilli sauce.'],
      equipment: ['Microwave', 'Bowl'],
    },
    pl: {
      title: 'Miska ryżu z łososiem wędzonym na ciepło',
      ingredients: ['125g ryżu do mikrofali', '100g łososia wędzonego na ciepło', '100g mrożonej edamame', '75g ogórka', '1 łyżka sosu sojowego', '1 łyżka słodkiego sosu chili'],
      steps: ['Włóż edamame do miski z odrobiną wody, przykryj i podgrzej w mikrofali 2–3 minuty. Odcedź.', 'Podgrzej ryż według opakowania i przełóż połowę do miski. Drugą połowę trzymaj w lodówce i zjedz w ciągu doby.', 'Pokrój ogórka. Rozdrobnij łososia na ryż, bez skóry, i dodaj edamame oraz ogórka.', 'Polej sosem sojowym i słodkim sosem chili.'],
      equipment: ['Mikrofalówka', 'Miska'],
    },
  },
  {
    id: 'bb-sausage-mash', collection: 'busy', category: 'dinner', servings: 1, minutes: 25, handsOn: 5, feel: 'savoury', nutrition: n(576, 40, 49, 23, 8, 9),
    en: {
      title: 'Chicken sausage and mash',
      ingredients: ['4 lean chicken sausages', '200g ready-made mashed potato', '80g frozen peas', '100ml gravy'],
      steps: ['Bake the sausages as the pack says (usually about 20 minutes at 200°C), turning halfway, until cooked through.', 'Heat the mash as the pack says.', 'Put the peas in a bowl with a splash of water, cover and microwave for 2–3 minutes. Drain.', 'Make the gravy with gravy granules and boiling water from the kettle, as the tub says.', 'Plate up and pour the gravy over the sausages.'],
      equipment: ['Oven', 'Baking tray', 'Microwave', 'Kettle'],
    },
    pl: {
      title: 'Kiełbaski z kurczaka z puree',
      ingredients: ['4 chude kiełbaski z kurczaka', '200g gotowego puree ziemniaczanego', '80g mrożonego groszku', '100ml sosu pieczeniowego'],
      steps: ['Upiecz kiełbaski według opakowania (zwykle około 20 minut w 200°C), w połowie obracając, aż będą upieczone w środku.', 'Podgrzej puree według opakowania.', 'Włóż groszek do miski z odrobiną wody, przykryj i podgrzej w mikrofali 2–3 minuty. Odcedź.', 'Przygotuj sos z granulatu i wrzątku z czajnika, według opakowania.', 'Nałóż na talerz i polej kiełbaski sosem.'],
      equipment: ['Piekarnik', 'Blacha', 'Mikrofalówka', 'Czajnik'],
    },
  },
  {
    id: 'bb-bbq-rice-bowl', collection: 'busy', category: 'lunch', servings: 1, minutes: 4, handsOn: 3, feel: 'savoury', nutrition: n(468, 41, 50, 12, 2, 7),
    en: {
      title: 'BBQ chicken rice bowl',
      ingredients: ['125g microwave rice', '100g roast chicken', '30g sweetcorn', '1 tbsp BBQ sauce', '20g grated cheddar'],
      steps: ['Pull the chicken off a shop-bought roast chicken, leave the skin, and tear it into strips.', 'Squeeze the rice pouch to break it up and tip half into a bowl with the chicken and sweetcorn. Keep the other half in the fridge and eat it within a day.', 'Cover and microwave for about 2 minutes, stirring halfway, until piping hot.', 'Drizzle with the BBQ sauce and sprinkle over the cheddar.', ROAST_TIP_EN],
      equipment: ['Microwave', 'Bowl'],
    },
    pl: {
      title: 'Miska ryżu z kurczakiem barbecue',
      ingredients: ['125g ryżu do mikrofali', '100g pieczonego kurczaka', '30g kukurydzy', '1 łyżka sosu barbecue', '20g startego cheddara'],
      steps: ['Zdejmij mięso z kupionego pieczonego kurczaka, bez skóry, i porwij na paski.', 'Rozgnieć ryż w torebce i przełóż połowę do miski razem z kurczakiem i kukurydzą. Drugą połowę trzymaj w lodówce i zjedz w ciągu doby.', 'Przykryj i podgrzej w mikrofali około 2 minut, w połowie mieszając, aż będzie gorące.', 'Polej sosem barbecue i posyp serem.', ROAST_TIP_PL],
      equipment: ['Mikrofalówka', 'Miska'],
    },
  },
  {
    id: 'bb-prawn-noodles', collection: 'busy', category: 'dinner', servings: 1, minutes: 6, handsOn: 3, feel: 'savoury', nutrition: n(459, 43, 61, 4, 6, 15),
    en: {
      title: 'Sweet chilli prawn noodles',
      ingredients: ['150g ready-to-wok noodles', '150g frozen stir-fry vegetables', '180g cooked king prawns', '1 tbsp soy sauce', '1 tbsp sweet chilli sauce'],
      steps: ['Put the frozen veg in a large bowl, cover and microwave for 3 minutes.', 'Loosen the noodles and add them with the prawns. Cover and microwave for 2 minutes more until piping hot.', 'Stir through the soy and sweet chilli sauce.'],
      equipment: ['Microwave', 'Bowl'],
    },
    pl: {
      title: 'Makaron z krewetkami w słodkim chili',
      ingredients: ['150g makaronu do woka', '150g mrożonej mieszanki warzyw do woka', '180g gotowanych krewetek królewskich', '1 łyżka sosu sojowego', '1 łyżka słodkiego sosu chili'],
      steps: ['Włóż mrożone warzywa do dużej miski, przykryj i podgrzej w mikrofali 3 minuty.', 'Rozluźnij makaron i dodaj go razem z krewetkami. Przykryj i podgrzej jeszcze 2 minuty, aż będzie gorące.', 'Wymieszaj z sosem sojowym i słodkim sosem chili.'],
      equipment: ['Mikrofalówka', 'Miska'],
    },
  },
  {
    id: 'bb-halloumi-pitta', collection: 'busy', category: 'lunch', servings: 1, minutes: 22, handsOn: 5, feel: 'savoury', nutrition: n(484, 44, 38, 16, 7, 5),
    en: {
      title: 'Peri-peri chicken and halloumi pitta',
      ingredients: ['100g chicken breast mini fillets', '40g light halloumi', '2 tbsp peri-peri sauce', '1 wholemeal pitta', '3 tbsp reduced-fat hummus', '20g lettuce', '½ tomato'],
      steps: ['Heat the oven to 200°C (180°C fan).', 'Slice the halloumi. Toss the chicken and halloumi in 1 tbsp of the peri-peri sauce on a lined tray.', 'Bake for 15–18 minutes, until the chicken is cooked through with no pink in the middle and the halloumi is golden.', 'Toast the pitta and open it up into a pocket. Slice the tomato.', 'Spread the hummus inside, stuff with the lettuce, tomato, chicken and halloumi, and drizzle with the rest of the sauce.'],
      equipment: ['Oven', 'Baking tray', 'Baking paper', 'Toaster'],
    },
    pl: {
      title: 'Pita z kurczakiem peri-peri i halloumi',
      ingredients: ['100g polędwiczek z kurczaka', '40g halloumi light', '2 łyżki sosu peri-peri', '1 pełnoziarnista pita', '3 łyżki humusu light', '20g sałaty', '½ pomidora'],
      steps: ['Rozgrzej piekarnik do 200°C (180°C z termoobiegiem).', 'Pokrój halloumi w plastry. Wymieszaj kurczaka i halloumi z 1 łyżką sosu peri-peri na blasze wyłożonej papierem.', 'Piecz 15–18 minut, aż kurczak będzie upieczony w środku, bez różowego koloru, a halloumi złociste.', 'Opiecz pitę w tosterze i otwórz jak kieszonkę. Pokrój pomidora.', 'Posmaruj środek humusem, włóż sałatę, pomidora, kurczaka i halloumi, i polej resztą sosu.'],
      equipment: ['Piekarnik', 'Blacha', 'Papier do pieczenia', 'Toster'],
    },
  },
  {
    id: 'bb-iced-coffee', collection: 'busy', category: 'snack', servings: 1, minutes: 3, handsOn: 3, feel: 'sweet', nutrition: n(267, 39, 15, 7, 1, 14),
    en: {
      title: 'Iced caramel protein coffee',
      ingredients: ['40g salted caramel protein powder', '250ml milk', '1 tsp instant coffee', '1 handful ice'],
      steps: ['Dissolve the coffee in 2 tbsp of hot water from the kettle, then add a splash of the cold milk to cool it.', 'Pour it into a shaker with the protein powder and the rest of the milk. Shake for 20 seconds.', 'Fill a tall glass with ice and pour it over.'],
      equipment: ['Shaker bottle', 'Kettle', 'Glass'],
    },
    pl: {
      title: 'Mrożona kawa proteinowa o smaku karmelu',
      ingredients: ['40g białka w proszku o smaku słonego karmelu', '250ml mleka', '1 łyżeczka kawy rozpuszczalnej', '1 garść lodu'],
      steps: ['Rozpuść kawę w 2 łyżkach gorącej wody z czajnika i dolej odrobinę zimnego mleka, żeby ostygła.', 'Wlej do shakera razem z białkiem i resztą mleka. Wstrząśnij przez 20 sekund.', 'Napełnij wysoką szklankę lodem i przelej kawę.'],
      equipment: ['Shaker', 'Czajnik', 'Szklanka'],
    },
  },
]
