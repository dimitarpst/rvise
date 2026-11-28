// Four small courses on things most people half-know, for demos and recordings: anyone watching can
// follow the exercise without the lecture. Each is one short "lecture" (the slide texts below) and five
// concepts read off it. `voices` are right reasons in a student's words, used only by scripts/seed-demo.mts.
import type { Concept } from "@/core/course";

export type DemoCourse = { title: string; file: string; pages: string[]; concepts: Concept[]; voices: Record<string, string[]> };

const says = (file: string, id: string, title: string, slide: number, summary: string, rows: [right: string, wrong: string, why: string][]): Concept => ({
  id, title, summary, source: `slide ${slide}`, file, from: slide, to: slide, template: "statement",
  statements: rows.map(([right, wrong, why], i) => ({ id: `${id}-${i + 1}`, slide, right, wrong, why })),
});

const SOLAR = "The Solar System";
const GEO = "World Geography";
const FOOD = "Healthy Eating";
const MATHS = "Everyday Maths";
const CHEM = "Chemistry";

const COURSES: DemoCourse[] = [
  {
    title: SOLAR,
    file: SOLAR,
    pages: [
      "The Solar System. Eight planets, one star, and how they compare.",
      "The Sun and its planets. The Sun is a star. Eight planets orbit it. In order from the Sun: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune. Mercury is the closest planet to the Sun. Neptune is the farthest. Earth is the third planet from the Sun. Jupiter is the largest planet.",
      "Two kinds of planet. Rocky planets: Mercury, Venus, Earth, Mars. They are small and have a solid surface. Giant planets: Jupiter, Saturn, Uranus, Neptune. They are large and have no solid surface to stand on.",
      "How big are the rocky planets? Diameter in km. Mercury: 4900. Venus: 12100. Earth: 12800. Mars: 6800. Earth is the largest of the four, Venus is almost the same size, Mars is about half as wide as Earth.",
      "How long is a year? The time a planet takes to go once around the Sun, in Earth days. Mercury: 88. Venus: 225. Earth: 365. Mars: 687. The farther a planet is from the Sun, the longer its year.",
      "Earth, Moon and light. Light from the Sun takes about 8 minutes to reach Earth. The Moon goes around the Earth about once every 27 days. Earth turns once on its axis every 24 hours, which gives day and night. Earth's axis is tilted, which gives the seasons. The Moon does not make its own light: it reflects sunlight.",
    ],
    concepts: [
      says(SOLAR, "order-of-the-planets", "The order of the planets", 2, "Eight planets orbit the Sun: Mercury is closest, Earth is third, Neptune is farthest, and Jupiter is the largest.", [
        ["Mercury is the closest planet to the Sun.", "Venus is the closest planet to the Sun.", "Slide 2 lists the planets in order from the Sun, and Mercury comes first. Venus is second."],
        ["Earth is the third planet from the Sun.", "Earth is the fourth planet from the Sun.", "Slide 2 gives the order Mercury, Venus, Earth, Mars, so Earth is third. Mars is fourth."],
        ["Neptune is the farthest planet from the Sun.", "Uranus is the farthest planet from the Sun.", "Slide 2 ends the list with Neptune. Uranus is the one before it."],
        ["Jupiter is the largest planet.", "Saturn is the largest planet.", "Slide 2 says Jupiter is the largest planet. Saturn is the second largest."],
        ["Eight planets orbit the Sun.", "Ten planets orbit the Sun.", "Slide 2 counts eight planets, from Mercury to Neptune."],
      ]),
      {
        id: "rocky-and-giant-planets", title: "Rocky planets and giant planets", summary: "The four planets nearest the Sun are small and rocky; the four farther out are giants with no solid surface.",
        source: "slide 3", file: SOLAR, from: 3, to: 3, template: "groups",
        groups: { slide: 3, groups: [{ name: "Rocky planets", items: ["Mercury", "Venus", "Earth", "Mars"] }, { name: "Giant planets", items: ["Jupiter", "Saturn", "Uranus", "Neptune"] }] },
      },
      {
        id: "size-of-the-rocky-planets", title: "Size of the rocky planets", summary: "Earth is the widest rocky planet, Venus is nearly the same, Mars is about half as wide, and Mercury is the smallest.",
        source: "slide 4", file: SOLAR, from: 4, to: 4, template: "chart",
        chart: { slide: 4, title: "Diameter of the rocky planets", unit: " km", bars: [{ label: "Mercury", value: 4900 }, { label: "Venus", value: 12100 }, { label: "Earth", value: 12800 }, { label: "Mars", value: 6800 }] },
      },
      {
        id: "length-of-a-year", title: "How long a year is", summary: "A year is one trip around the Sun, and it gets longer the farther out a planet is: 88 days on Mercury, 687 on Mars.",
        source: "slide 5", file: SOLAR, from: 5, to: 5, template: "chart",
        chart: { slide: 5, title: "Length of a year", unit: " days", bars: [{ label: "Mercury", value: 88 }, { label: "Venus", value: 225 }, { label: "Earth", value: 365 }, { label: "Mars", value: 687 }] },
      },
      says(SOLAR, "earth-moon-and-light", "Earth, Moon and light", 6, "Sunlight needs about 8 minutes to reach Earth, the Moon circles Earth in about 27 days, and Earth's spin and tilt give day, night and the seasons.", [
        ["Light from the Sun takes about 8 minutes to reach Earth.", "Light from the Sun takes about 8 seconds to reach Earth.", "Slide 6 gives about 8 minutes. The Sun is far enough away that even light needs minutes, not seconds."],
        ["The Moon goes around the Earth about once every 27 days.", "The Moon goes around the Earth about once every 27 hours.", "Slide 6 says about 27 days, which is roughly a month."],
        ["Earth turns once on its axis every 24 hours.", "Earth turns once on its axis every 365 days.", "Slide 6 says one turn takes 24 hours, which gives day and night. 365 days is one trip around the Sun."],
        ["Earth's tilted axis gives the seasons.", "Earth's distance from the Sun gives the seasons.", "Slide 6 says the tilt of the axis gives the seasons, not the distance."],
        ["The Moon reflects sunlight.", "The Moon makes its own light.", "Slide 6 says the Moon does not make its own light: it reflects sunlight."],
      ]),
    ],
    voices: {
      "order-of-the-planets": ["The order is Mercury, Venus, Earth, Mars and so on, so that one was in the wrong place.", "I went through the order from the Sun and it didn't match.", "Jupiter is the biggest one and Mercury is the first, the sentence mixed that up."],
      "rocky-and-giant-planets": ["The first four planets are the rocky ones, it was on the wrong side.", "That planet is one of the big gas ones, not a rocky one.", "Only Mercury, Venus, Earth and Mars are rocky."],
      "size-of-the-rocky-planets": ["Earth should be the biggest bar and Mercury the smallest, that one broke the order.", "Mars is about half of Earth, the bar was way off.", "Venus and Earth are almost the same size, so that bar couldn't be right."],
      "length-of-a-year": ["Earth's year is 365 days, the bar showed something else.", "The farther from the Sun the longer the year, that bar didn't fit the pattern.", "Mercury has the shortest year, 88 days."],
      "earth-moon-and-light": ["It's 8 minutes for light, not seconds.", "The Moon takes about a month, the sentence said something much shorter.", "Seasons come from the tilt, not from how far the Sun is.", "One spin is 24 hours, a year is the trip around the Sun."],
    },
  },
  {
    title: GEO,
    file: GEO,
    pages: [
      "World Geography. Continents, oceans, capitals and rivers.",
      "The continents by size. Area in million square km. Asia: 44.6. Africa: 30.4. North America: 24.7. South America: 17.8. Antarctica: 14.2. Europe: 10.2. Asia is the largest continent. Europe is smaller than Antarctica.",
      "Capitals that are not the biggest city. The capital of Australia is Canberra. The capital of Canada is Ottawa. The capital of Brazil is Brasília. The capital of Turkey is Ankara. The capital of Switzerland is Bern.",
      "Which continent? In Africa: Kenya, Nigeria, Egypt, Morocco. In South America: Peru, Chile, Argentina, Colombia.",
      "The oceans. There are five oceans. The Pacific is the largest ocean. The Atlantic is the second largest. The Arctic is the smallest ocean. Oceans cover about 71% of the Earth's surface.",
      "The longest rivers. Length in km. Nile: 6650. Amazon: 6400. Yangtze: 6300. Mississippi-Missouri: 6275. The Nile is in Africa, the Amazon in South America, the Yangtze in Asia.",
    ],
    concepts: [
      {
        id: "continents-by-size", title: "The continents by size", summary: "Asia is by far the largest continent, Africa is second, and Europe is smaller than Antarctica.",
        source: "slide 2", file: GEO, from: 2, to: 2, template: "chart",
        chart: { slide: 2, title: "Area of the continents", unit: "M km²", bars: [{ label: "Asia", value: 44.6 }, { label: "Africa", value: 30.4 }, { label: "North America", value: 24.7 }, { label: "South America", value: 17.8 }, { label: "Antarctica", value: 14.2 }, { label: "Europe", value: 10.2 }] },
      },
      says(GEO, "capitals", "Capitals that are not the biggest city", 3, "Several well-known countries have a capital that is not their largest city: Canberra, Ottawa, Brasília, Ankara, Bern.", [
        ["The capital of Australia is Canberra.", "The capital of Australia is Sydney.", "Slide 3 gives Canberra. Sydney is the largest city, not the capital."],
        ["The capital of Canada is Ottawa.", "The capital of Canada is Toronto.", "Slide 3 gives Ottawa. Toronto is the largest city, not the capital."],
        ["The capital of Brazil is Brasília.", "The capital of Brazil is Rio de Janeiro.", "Slide 3 gives Brasília. Rio de Janeiro is better known, but it is not the capital."],
        ["The capital of Turkey is Ankara.", "The capital of Turkey is Istanbul.", "Slide 3 gives Ankara. Istanbul is the largest city, not the capital."],
        ["The capital of Switzerland is Bern.", "The capital of Switzerland is Zurich.", "Slide 3 gives Bern. Zurich is the largest city, not the capital."],
      ]),
      {
        id: "which-continent", title: "Which continent a country is on", summary: "Kenya, Nigeria, Egypt and Morocco are in Africa; Peru, Chile, Argentina and Colombia are in South America.",
        source: "slide 4", file: GEO, from: 4, to: 4, template: "groups",
        groups: { slide: 4, groups: [{ name: "Africa", items: ["Kenya", "Nigeria", "Egypt", "Morocco"] }, { name: "South America", items: ["Peru", "Chile", "Argentina", "Colombia"] }] },
      },
      says(GEO, "the-oceans", "The oceans", 5, "There are five oceans; the Pacific is the largest, the Arctic the smallest, and together they cover about 71% of the Earth.", [
        ["The Pacific is the largest ocean.", "The Atlantic is the largest ocean.", "Slide 5 says the Pacific is the largest. The Atlantic is second."],
        ["The Arctic is the smallest ocean.", "The Indian Ocean is the smallest ocean.", "Slide 5 says the Arctic is the smallest ocean."],
        ["There are five oceans.", "There are three oceans.", "Slide 5 counts five oceans."],
        ["Oceans cover about 71% of the Earth's surface.", "Oceans cover about 31% of the Earth's surface.", "Slide 5 gives about 71%: most of the Earth's surface is water."],
        ["The Atlantic is the second largest ocean.", "The Arctic is the second largest ocean.", "Slide 5 puts the Atlantic second. The Arctic is the smallest."],
      ]),
      {
        id: "longest-rivers", title: "The longest rivers", summary: "The Nile is the longest river at about 6650 km, just ahead of the Amazon, the Yangtze and the Mississippi-Missouri.",
        source: "slide 6", file: GEO, from: 6, to: 6, template: "chart",
        chart: { slide: 6, title: "Length of the longest rivers", unit: " km", bars: [{ label: "Nile", value: 6650 }, { label: "Amazon", value: 6400 }, { label: "Yangtze", value: 6300 }, { label: "Mississippi-Missouri", value: 6275 }] },
      },
    ],
    voices: {
      "continents-by-size": ["Asia is the biggest and Europe is one of the smallest, that bar didn't fit.", "Africa is second after Asia, the bar was too small for that.", "The bars should go down from Asia to Europe and one jumped out."],
      capitals: ["That's the biggest city, not the capital.", "The capital is the less famous city, the sentence named the famous one.", "Canberra is the capital, Sydney is just the largest city."],
      "which-continent": ["That country is in South America, not Africa.", "It was on the wrong continent, I know it's in Africa.", "Peru and Chile are next to each other in South America, that one didn't belong."],
      "the-oceans": ["The Pacific is the largest, the Atlantic comes second.", "Most of the Earth is water, about 71%, so 31 can't be right.", "There are five oceans and the Arctic is the smallest."],
      "longest-rivers": ["All four rivers are about the same length, that bar was far too short.", "The Nile is the longest one, the bar didn't show that.", "A river can't be half the length of the others when they are all around 6000 km."],
    },
  },
  {
    title: FOOD,
    file: FOOD,
    pages: [
      "Healthy Eating. What is in our food, and how much of it we need.",
      "Energy in food. Energy per gram, in kcal. Fat: 9. Alcohol: 7. Protein: 4. Carbohydrate: 4. Fat has more than twice the energy of protein or carbohydrate per gram.",
      "Food groups. Protein foods: chicken, eggs, fish, beans. Starchy foods: rice, bread, pasta, potatoes. A balanced plate has both, and plenty of vegetables.",
      "What the World Health Organization advises for adults. Eat at least 400 g of fruit and vegetables a day. Eat less than 5 g of salt a day. Free sugars should be less than 10% of daily energy. Fat should be less than 30% of daily energy. Trans fats should be less than 1% of daily energy.",
      "Sugar in drinks. Grams of sugar in 100 ml. Cola: 10.6. Orange juice: 8.4. Milk: 4.8. Water: 0. A glass of orange juice has almost as much sugar as a glass of cola.",
      "Reading a food label. Ingredients are listed from the largest amount to the smallest. Nutrition values are given per 100 g or per 100 ml. Energy is shown in kJ and in kcal. One kcal is about 4.2 kJ. Allergens are highlighted in the ingredients list.",
    ],
    concepts: [
      {
        id: "energy-per-gram", title: "Energy in fat, protein and carbohydrate", summary: "A gram of fat has 9 kcal, more than twice the 4 kcal in a gram of protein or carbohydrate; alcohol has 7.",
        source: "slide 2", file: FOOD, from: 2, to: 2, template: "chart",
        chart: { slide: 2, title: "Energy in one gram", unit: " kcal", bars: [{ label: "Fat", value: 9 }, { label: "Alcohol", value: 7 }, { label: "Protein", value: 4 }, { label: "Carbohydrate", value: 4 }] },
      },
      {
        id: "food-groups", title: "Protein foods and starchy foods", summary: "Chicken, eggs, fish and beans are protein foods; rice, bread, pasta and potatoes are starchy foods.",
        source: "slide 3", file: FOOD, from: 3, to: 3, template: "groups",
        groups: { slide: 3, groups: [{ name: "Protein foods", items: ["Chicken", "Eggs", "Fish", "Beans"] }, { name: "Starchy foods", items: ["Rice", "Bread", "Pasta", "Potatoes"] }] },
      },
      says(FOOD, "daily-advice", "How much a day", 4, "The WHO advises at least 400 g of fruit and vegetables and less than 5 g of salt a day, with free sugars under 10% and fat under 30% of daily energy.", [
        ["Adults should eat at least 400 g of fruit and vegetables a day.", "Adults should eat at most 400 g of fruit and vegetables a day.", "Slide 4 says at least 400 g: it is a minimum, not a limit."],
        ["Adults should eat less than 5 g of salt a day.", "Adults should eat less than 50 g of salt a day.", "Slide 4 gives less than 5 g, which is about a teaspoon. 50 g would be ten times that."],
        ["Free sugars should be less than 10% of daily energy.", "Free sugars should be less than 50% of daily energy.", "Slide 4 gives less than 10% for free sugars."],
        ["Fat should be less than 30% of daily energy.", "Fat should be less than 3% of daily energy.", "Slide 4 gives less than 30% for fat. It is trans fats that should stay under 1%."],
        ["Trans fats should be less than 1% of daily energy.", "Trans fats should be less than 30% of daily energy.", "Slide 4 gives less than 1% for trans fats. 30% is the figure for all fat."],
      ]),
      {
        id: "sugar-in-drinks", title: "Sugar in drinks", summary: "Cola has about 10.6 g of sugar in 100 ml and orange juice nearly as much; milk has about half of that, and water none.",
        source: "slide 5", file: FOOD, from: 5, to: 5, template: "chart",
        chart: { slide: 5, title: "Sugar in 100 ml", unit: " g", bars: [{ label: "Cola", value: 10.6 }, { label: "Orange juice", value: 8.4 }, { label: "Milk", value: 4.8 }, { label: "Water", value: 0 }] },
      },
      says(FOOD, "reading-a-label", "Reading a food label", 6, "On a label the ingredients run from the largest amount to the smallest, values are per 100 g or 100 ml, and energy is given in kJ and kcal.", [
        ["Ingredients are listed from the largest amount to the smallest.", "Ingredients are listed in alphabetical order.", "Slide 6 says the list runs from the largest amount to the smallest, so the first ingredient is the main one."],
        ["Nutrition values are given per 100 g or per 100 ml.", "Nutrition values are given per 1 g or per 1 ml.", "Slide 6 says per 100 g or per 100 ml, which makes products easy to compare."],
        ["One kcal is about 4.2 kJ.", "One kcal is about 42 kJ.", "Slide 6 gives about 4.2 kJ for one kcal."],
        ["Energy is shown in kJ and in kcal.", "Energy is shown in grams and in litres.", "Slide 6 says energy is shown in kJ and kcal. Grams and litres measure amount, not energy."],
        ["Allergens are highlighted in the ingredients list.", "Allergens are left out of the ingredients list.", "Slide 6 says allergens are highlighted in the list, so they are easy to find."],
      ]),
    ],
    voices: {
      "energy-per-gram": ["Fat has the most energy, 9 per gram, the bar was wrong for that.", "Protein and carbs are both 4, so those two bars should be the same.", "Fat is more than double protein, the chart didn't show that."],
      "food-groups": ["That one is a starchy food like bread and pasta, not a protein food.", "Eggs and fish are protein, it was sitting with the rice.", "Potatoes go with rice and pasta."],
      "daily-advice": ["Salt should be under 5 g, the number in the sentence was much bigger.", "It's at least 400 g of fruit and veg, not at most.", "Sugar should stay under 10 percent, half of your energy from sugar makes no sense.", "30% is for all fat and 1% for trans fats, the sentence swapped them."],
      "sugar-in-drinks": ["Water has no sugar and cola has the most, that bar was off.", "Juice has nearly as much sugar as cola, so that bar was too low.", "Milk is about half of cola."],
      "reading-a-label": ["The first ingredient is the one there's most of, it's not alphabetical.", "Labels are per 100 g so you can compare.", "Energy is in kJ and kcal, grams are for weight."],
    },
  },
  {
    title: MATHS,
    file: MATHS,
    pages: [
      "Everyday Maths. Fractions, percentages, averages and the order of operations.",
      "Fractions as percentages. 1/2 is 50%. 1/4 is 25%. 1/5 is 20%. 1/10 is 10%. 3/4 is 75%. To turn a fraction into a percentage, divide and multiply by 100.",
      "A percentage of a number. 10% of 200 is 20. 50% of 80 is 40. 25% of 60 is 15. A 20% discount on a price of 50 euros takes off 10 euros. Raising 100 by 10% and then lowering the result by 10% gives 99, not 100.",
      "Prime numbers. A prime number has exactly two divisors: 1 and itself. Prime numbers: 2, 3, 5, 7. Not prime: 4, 6, 8, 9. 2 is the only even prime number.",
      "Mean, median, mode. Take the numbers 2, 3, 3, 4, 18. The mean is 6: add them up and divide by how many there are. The median is 3: the middle value when they are in order. The mode is 3: the value that appears most often. The range is 16: the largest minus the smallest. One very large value pulls the mean up much more than the median.",
      "The order of operations. Brackets first, then powers, then multiplication and division, then addition and subtraction. 2 + 3 × 4 = 14. (2 + 3) × 4 = 20. 10 − 4 ÷ 2 = 8. 2 × 3² = 18. 8 ÷ 2 × 4 = 16.",
    ],
    concepts: [
      {
        id: "fractions-as-percentages", title: "Fractions as percentages", summary: "Common fractions and their percentages: a half is 50%, a quarter 25%, a fifth 20%, a tenth 10%, three quarters 75%.",
        source: "slide 2", file: MATHS, from: 2, to: 2, template: "chart",
        chart: { slide: 2, title: "Fractions as percentages", unit: "%", bars: [{ label: "1/2", value: 50 }, { label: "1/4", value: 25 }, { label: "1/5", value: 20 }, { label: "1/10", value: 10 }, { label: "3/4", value: 75 }] },
      },
      says(MATHS, "percentage-of-a-number", "A percentage of a number", 3, "Finding a percentage of a number: 10% of 200 is 20, a 20% discount on 50 euros is 10 euros, and up 10% then down 10% does not get you back.", [
        ["10% of 200 is 20.", "10% of 200 is 2.", "Slide 3: 10% is a tenth, and a tenth of 200 is 20."],
        ["50% of 80 is 40.", "50% of 80 is 160.", "Slide 3: 50% is a half, and half of 80 is 40. 160 is double, not half."],
        ["25% of 60 is 15.", "25% of 60 is 25.", "Slide 3: 25% is a quarter, and a quarter of 60 is 15."],
        ["A 20% discount on a price of 50 euros takes off 10 euros.", "A 20% discount on a price of 50 euros takes off 20 euros.", "Slide 3: 20% of 50 is 10, so the discount is 10 euros. 20 is the percentage, not the amount."],
        ["Raising 100 by 10% and then lowering the result by 10% gives 99.", "Raising 100 by 10% and then lowering the result by 10% gives 100.", "Slide 3: 100 goes up to 110, and 10% of 110 is 11, so it comes down to 99, not back to 100."],
      ]),
      {
        id: "prime-numbers", title: "Prime numbers", summary: "A prime number has exactly two divisors, 1 and itself: 2, 3, 5 and 7 are prime; 4, 6, 8 and 9 are not.",
        source: "slide 4", file: MATHS, from: 4, to: 4, template: "groups",
        groups: { slide: 4, groups: [{ name: "Prime", items: ["2", "3", "5", "7"] }, { name: "Not prime", items: ["4", "6", "8", "9"] }] },
      },
      says(MATHS, "mean-median-mode", "Mean, median and mode", 5, "For 2, 3, 3, 4, 18 the mean is 6, the median 3, the mode 3 and the range 16; one very large value moves the mean far more than the median.", [
        ["The mean of 2, 3, 3, 4, 18 is 6.", "The mean of 2, 3, 3, 4, 18 is 3.", "Slide 5: the five numbers add up to 30, and 30 divided by 5 is 6. 3 is the median."],
        ["The median of 2, 3, 3, 4, 18 is 3.", "The median of 2, 3, 3, 4, 18 is 6.", "Slide 5: the median is the middle value in order, which is 3. 6 is the mean."],
        ["The mode of 2, 3, 3, 4, 18 is 3.", "The mode of 2, 3, 3, 4, 18 is 18.", "Slide 5: the mode is the value that appears most often, and 3 appears twice. 18 is only the largest."],
        ["The range of 2, 3, 3, 4, 18 is 16.", "The range of 2, 3, 3, 4, 18 is 18.", "Slide 5: the range is the largest minus the smallest, 18 minus 2, which is 16."],
        ["One very large value pulls the mean up much more than the median.", "One very large value pulls the median up much more than the mean.", "Slide 5: the 18 lifts the mean to 6 while the median stays at 3, so it is the mean that moves."],
      ]),
      says(MATHS, "order-of-operations", "The order of operations", 6, "Brackets first, then powers, then multiplication and division, then addition and subtraction: 2 + 3 × 4 is 14, not 20.", [
        ["2 + 3 × 4 = 14", "2 + 3 × 4 = 20", "Slide 6: multiplication comes before addition, so it is 2 + 12 = 14. 20 would need brackets around 2 + 3."],
        ["(2 + 3) × 4 = 20", "(2 + 3) × 4 = 14", "Slide 6: brackets come first, so it is 5 × 4 = 20."],
        ["10 − 4 ÷ 2 = 8", "10 − 4 ÷ 2 = 3", "Slide 6: division comes before subtraction, so it is 10 − 2 = 8."],
        ["2 × 3² = 18", "2 × 3² = 36", "Slide 6: powers come before multiplication, so it is 2 × 9 = 18."],
        ["8 ÷ 2 × 4 = 16", "8 ÷ 2 × 4 = 1", "Slide 6: division and multiplication are done from left to right, so it is 4 × 4 = 16."],
      ]),
    ],
    voices: {
      "fractions-as-percentages": ["A half is 50% and a quarter is 25%, that bar didn't match.", "1/10 is 10%, the bar showed something else.", "Three quarters is the biggest one here, 75%."],
      "percentage-of-a-number": ["10% is just a tenth, so of 200 it's 20.", "Half of 80 is 40, the sentence doubled it instead.", "After going up 10% you take 10% off a bigger number, so you end at 99.", "20% of 50 is 10 euros, not 20."],
      "prime-numbers": ["That number can be divided by 2 or 3, so it isn't prime.", "It only divides by 1 and itself, so it is prime and was in the wrong group.", "9 is 3 times 3, not prime."],
      "mean-median-mode": ["They add up to 30 and there are five numbers, so the mean is 6.", "The middle number is 3, that's the median, the sentence mixed it with the mean.", "The 18 only changes the mean, the median stays 3.", "Range is 18 minus 2."],
      "order-of-operations": ["You multiply before you add, so it's 2 plus 12.", "Brackets go first.", "The power comes before the times, 3 squared is 9 and then times 2.", "Division before the minus, so 10 minus 2."],
    },
  },
  {
    title: CHEM,
    file: CHEM,
    pages: [
      "Chemistry: reactions you can see. When two substances react, each product goes one of three ways: it leaves the liquid as a gas, it settles out as a solid (a precipitate), or it stays dissolved.",
      "Carbonic acid breaks down. H₂CO₃ breaks down into water, H₂O, and carbon dioxide, CO₂. The CO₂ leaves the liquid as a gas: this is the fizz in a soft drink. The H₂O stays as water.",
      "Lead iodide, the golden rain. Pb(NO₃)₂ + KI gives lead iodide, PbI₂, and potassium nitrate, KNO₃. PbI₂ does not dissolve in water: it settles out as a bright yellow solid. KNO₃ stays dissolved. Lead compounds very often fall out as a precipitate.",
      "Zinc and hydrochloric acid. Zn + HCl gives zinc chloride, ZnCl₂, and hydrogen, H₂. The H₂ leaves as a gas: the zinc fizzes. The ZnCl₂ stays dissolved.",
      "Chalk and hydrochloric acid. CaCO₃ + HCl gives calcium chloride, CaCl₂, water, H₂O, and carbon dioxide, CO₂. The CO₂ bubbles off as a gas. The CaCl₂ stays dissolved. The H₂O stays as water.",
      "Copper hydroxide. CuSO₄ + NaOH gives copper hydroxide, Cu(OH)₂, and sodium sulfate, Na₂SO₄. Cu(OH)₂ settles out as a pale blue solid. Na₂SO₄ stays dissolved.",
      "Silver chloride. AgNO₃ + NaCl gives silver chloride, AgCl, and sodium nitrate, NaNO₃. AgCl settles out as a white solid. NaNO₃ stays dissolved.",
    ],
    concepts: [
      {
        id: "carbonic-acid-breaks-down", title: "Carbonic acid breaks down", source: "slide 2", file: CHEM, from: 2, to: 2, template: "reaction",
        summary: "H₂CO₃ breaks down into water and carbon dioxide; the CO₂ leaves as a gas and the water stays.",
        reaction: { slide: 2, reactants: ["H₂CO₃"], products: [
          { formula: "H₂O", name: "water", fate: "water", instead: ["H₂"] },
          { formula: "CO₂", name: "carbon dioxide", fate: "gas", instead: ["O₂", "CO"] },
        ] },
      },
      {
        id: "lead-iodide", title: "Lead iodide, the golden rain", source: "slide 3", file: CHEM, from: 3, to: 3, template: "reaction",
        summary: "Lead nitrate and potassium iodide give lead iodide, which settles out as a yellow solid, and potassium nitrate, which stays dissolved.",
        reaction: { slide: 3, reactants: ["Pb(NO₃)₂", "KI"], products: [
          { formula: "PbI₂", name: "lead iodide", fate: "precipitate", color: "#e8b91a", instead: ["PbO"] },
          { formula: "KNO₃", name: "potassium nitrate", fate: "dissolved", instead: ["KNO₂"] },
        ] },
      },
      {
        id: "zinc-and-acid", title: "Zinc and hydrochloric acid", source: "slide 4", file: CHEM, from: 4, to: 4, template: "reaction",
        summary: "Zinc in hydrochloric acid gives zinc chloride, which stays dissolved, and hydrogen, which leaves as a gas.",
        reaction: { slide: 4, reactants: ["Zn", "HCl"], products: [
          { formula: "ZnCl₂", name: "zinc chloride", fate: "dissolved", instead: ["ZnO"] },
          { formula: "H₂", name: "hydrogen", fate: "gas", instead: ["Cl₂", "O₂"] },
        ] },
      },
      {
        id: "chalk-and-acid", title: "Chalk and hydrochloric acid", source: "slide 5", file: CHEM, from: 5, to: 5, template: "reaction",
        summary: "Chalk in hydrochloric acid gives calcium chloride, which stays dissolved, water, and carbon dioxide, which bubbles off as a gas.",
        reaction: { slide: 5, reactants: ["CaCO₃", "HCl"], products: [
          { formula: "CaCl₂", name: "calcium chloride", fate: "dissolved", instead: ["CaO"] },
          { formula: "H₂O", name: "water", fate: "water", instead: ["H₂"] },
          { formula: "CO₂", name: "carbon dioxide", fate: "gas", instead: ["O₂", "H₂"] },
        ] },
      },
      {
        id: "copper-hydroxide", title: "Copper hydroxide", source: "slide 6", file: CHEM, from: 6, to: 6, template: "reaction",
        summary: "Copper sulfate and sodium hydroxide give copper hydroxide, which settles out as a pale blue solid, and sodium sulfate, which stays dissolved.",
        reaction: { slide: 6, reactants: ["CuSO₄", "NaOH"], products: [
          { formula: "Cu(OH)₂", name: "copper hydroxide", fate: "precipitate", color: "#5aa9e6", instead: ["CuO"] },
          { formula: "Na₂SO₄", name: "sodium sulfate", fate: "dissolved", instead: ["Na₂S"] },
        ] },
      },
      {
        id: "silver-chloride", title: "Silver chloride", source: "slide 7", file: CHEM, from: 7, to: 7, template: "reaction",
        summary: "Silver nitrate and table salt give silver chloride, which settles out as a white solid, and sodium nitrate, which stays dissolved.",
        reaction: { slide: 7, reactants: ["AgNO₃", "NaCl"], products: [
          { formula: "AgCl", name: "silver chloride", fate: "precipitate", color: "#f4f4f2", instead: ["Ag₂O"] },
          { formula: "NaNO₃", name: "sodium nitrate", fate: "dissolved", instead: ["NaNO₂"] },
        ] },
      },
    ],
    voices: {
      "carbonic-acid-breaks-down": ["CO2 is a gas, it bubbles away, it doesn't sink.", "That's the fizz, the CO2 leaves as gas.", "It breaks into water and CO2, not oxygen.", "carbon dioxide goes up, water stays"],
      "lead-iodide": ["Lead iodide doesn't dissolve, it falls down as the yellow stuff.", "Lead compounds settle out, it should be at the bottom.", "PbI2 is the yellow solid, not dissolved.", "the lead goes with the iodide, not oxygen"],
      "zinc-and-acid": ["Zinc in acid gives hydrogen, not chlorine.", "The gas from zinc and acid is hydrogen.", "Zinc chloride stays in the liquid, the hydrogen bubbles off.", "H2 is the gas, it can't sink"],
      "chalk-and-acid": ["Chalk and acid make CO2, that's the bubbles.", "Calcium chloride is dissolved, it's not calcium oxide.", "CO2 goes up as a gas, the rest stays in the liquid.", "it should be CaCl2, the chlorine comes from the acid"],
      "copper-hydroxide": ["Copper hydroxide is the blue solid, it settles.", "Cu(OH)2 falls out, it doesn't stay dissolved.", "The sodium sulfate stays dissolved, the copper one sinks.", "it's copper hydroxide not copper oxide"],
      "silver-chloride": ["Silver chloride is the white solid at the bottom.", "AgCl doesn't dissolve, it falls out.", "Sodium nitrate stays dissolved.", "the silver goes with the chloride"],
    },
  },
];

/**
 * The opening lesson of each course: its concepts in the order a newcomer meets them, so the first five
 * exercises go through every kind the course has (a chart first, then groups, then sentences), and for
 * each the seed of the exercise it opens on. The seeds were picked by trying them until the planted
 * mistake was one anyone can spot; the third entry says what that mistake is.
 */
const OPENING: Record<string, [concept: string, seed: number, mistake: string][]> = {
  [SOLAR]: [
    ["size-of-the-rocky-planets", 30, "Mars drawn at 13600 km, wider than Earth"],
    ["rocky-and-giant-planets", 6, "Jupiter under the rocky planets"],
    ["order-of-the-planets", 16, "Earth is the fourth planet from the Sun"],
    ["length-of-a-year", 2, "Earth's year drawn at 183 days"],
    ["earth-moon-and-light", 1, "The Moon makes its own light"],
  ],
  [GEO]: [
    ["continents-by-size", 23, "Asia drawn at 22.3M km², smaller than Africa"],
    ["which-continent", 12, "Egypt under South America"],
    ["capitals", 10, "The capital of Australia is Sydney"],
    ["longest-rivers", 8, "The Nile drawn at 3325 km, half the others"],
    ["the-oceans", 10, "The Atlantic is the largest ocean"],
  ],
  [FOOD]: [
    ["energy-per-gram", 6, "Protein drawn at 8 kcal, twice carbohydrate"],
    ["food-groups", 1, "Bread under the protein foods"],
    ["daily-advice", 16, "Less than 50 g of salt a day"],
    ["sugar-in-drinks", 4, "Water drawn with 5.3 g of sugar"],
    ["reading-a-label", 10, "Ingredients are listed in alphabetical order"],
  ],
  [MATHS]: [
    ["fractions-as-percentages", 6, "1/5 drawn at 40%"],
    ["prime-numbers", 4, "9 under the primes"],
    ["percentage-of-a-number", 16, "50% of 80 is 160"],
    ["order-of-operations", 10, "2 + 3 × 4 = 20"],
    ["mean-median-mode", 10, "The mean of 2, 3, 3, 4, 18 is 3"],
  ],
  // Both kinds of mistake: a product going the wrong way, and the wrong product.
  [CHEM]: [
    ["carbonic-acid-breaks-down", 6, "CO₂ drawn settling to the bottom as a solid"],
    ["lead-iodide", 9, "PbI₂ drawn staying dissolved"],
    ["zinc-and-acid", 2, "Cl₂ instead of H₂ bubbling off"],
    ["chalk-and-acid", 12, "CaO instead of CaCl₂"],
    ["copper-hydroxide", 9, "Cu(OH)₂ drawn staying dissolved"],
    ["silver-chloride", 7, "AgCl drawn leaving as a gas"],
  ],
};

export const demoCourses: DemoCourse[] = COURSES.map((c) => ({
  ...c,
  concepts: OPENING[c.title].map(([id, seed]) => ({ ...c.concepts.find((k) => k.id === id)!, firstSeed: seed })),
}));
