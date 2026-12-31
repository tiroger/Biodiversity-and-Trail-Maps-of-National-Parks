import type { Abundance, Conservation, LifeGroup } from "@parks/core/vocab";

/** Words and colours for the tree of life. */
/** Branches in circle order. Neighbouring colours were checked for colour-blind readers. */
export const GROUPS: { id: LifeGroup; name: string; color: string }[] = [
  { id: "fish", name: "Fish", color: "#eb6263" },
  { id: "birds", name: "Birds", color: "#338ced" },
  { id: "mammals", name: "Mammals", color: "#e76624" },
  { id: "reptiles", name: "Reptiles and amphibians", color: "#00a888" },
  { id: "insects", name: "Insects and spiders", color: "#d28e05" },
  { id: "small", name: "Snails, crabs and more", color: "#e24d8b" },
  { id: "plants", name: "Plants", color: "#0aac23" },
  { id: "fungi", name: "Fungi, algae and microbes", color: "#9887ef" },
];

/** Everyday names for the larger orders. Any order not listed shows its scientific name. */
export const ORDER_NAMES: Record<string, string> = {
  Rodentia: "Rodents", Carnivora: "Cats, dogs, bears and kin", Chiroptera: "Bats", Soricomorpha: "Shrews and moles", Eulipotyphla: "Shrews and moles",
  Artiodactyla: "Deer, bison and sheep", Cetacea: "Whales and dolphins", Lagomorpha: "Rabbits, hares and pikas",
  Perissodactyla: "Horses and kin", Didelphimorphia: "Opossums", Sirenia: "Manatees", Cingulata: "Armadillos",
  Passeriformes: "Songbirds and perching birds", Charadriiformes: "Shorebirds, gulls and auks", Anseriformes: "Ducks, geese and swans",
  Galliformes: "Grouse, quail and turkeys", Accipitriformes: "Hawks and eagles", Strigiformes: "Owls", Piciformes: "Woodpeckers",
  Pelecaniformes: "Pelicans, herons and ibises", Procellariiformes: "Albatrosses and petrels", Apodiformes: "Hummingbirds and swifts",
  Columbiformes: "Doves and pigeons", Suliformes: "Cormorants and boobies", Gruiformes: "Cranes and rails", Falconiformes: "Falcons",
  Caprimulgiformes: "Nightjars", Podicipediformes: "Grebes", Cuculiformes: "Cuckoos and roadrunners", Gaviiformes: "Loons",
  Coraciiformes: "Kingfishers",
  Squamata: "Lizards and snakes", Testudines: "Turtles", Crocodilia: "Alligators and crocodiles",
  Anura: "Frogs and toads", Caudata: "Salamanders and newts",
  Coleoptera: "Beetles", Lepidoptera: "Butterflies and moths", Diptera: "Flies", Hymenoptera: "Bees, wasps and ants",
  Hemiptera: "True bugs", Trichoptera: "Caddisflies", Odonata: "Dragonflies and damselflies", Plecoptera: "Stoneflies",
  Ephemeroptera: "Mayflies", Orthoptera: "Grasshoppers and crickets", Araneae: "Spiders",
  Asterales: "Daisies, sunflowers and kin", Poales: "Grasses and sedges", Fabales: "Peas and kin", Rosales: "Roses and kin",
  Lamiales: "Mints and kin", Polypodiales: "Ferns", Pinales: "Conifers", Fagales: "Oaks, birches and kin",
  Asparagales: "Orchids, irises and kin", Liliales: "Lilies and kin", Caryophyllales: "Cactuses, pinks and kin",
  Ranunculales: "Buttercups and poppies", Brassicales: "Mustards and kin", Ericales: "Heathers and primroses",
  Salmoniformes: "Trout and salmon", Cypriniformes: "Minnows and suckers", Perciformes: "Perch and kin",
  Siluriformes: "Catfish", Scorpaeniformes: "Sculpins and rockfish", Acipenseriformes: "Sturgeons and paddlefish",
};
export const orderName = (order: string | null) => (order ? ORDER_NAMES[order] ?? order : "Not sorted yet");

export const ABUNDANCE: Partial<Record<Abundance, string>> = {
  abundant: "You have a very good chance of finding it here.", common: "It is common here.", uncommon: "It is uncommon here.",
  occasional: "It turns up here now and then.", rare: "It is rare here.", unknown: "Nobody has recorded how common it is here.",
};
export const CONSERVATION: Partial<Record<Conservation, string>> = {
  endangered: "It is endangered, which means it could disappear for good.", threatened: "It is threatened, which means it could become endangered.",
  proposed_endangered: "It may soon be listed as endangered.", proposed_threatened: "It may soon be listed as threatened.",
  in_recovery: "It was in trouble and is recovering.", species_of_concern: "Scientists are keeping a close eye on it.",
  under_review: "Scientists are checking whether it needs protection.",
};
export const NEEDS_PROTECTION = new Set<Conservation>(["endangered", "threatened", "proposed_endangered", "proposed_threatened"]);
export const titleOf = (species: { common: string | null; scientific: string }) => species.common ?? species.scientific;
export const groupOf = (id: string) => GROUPS.find((group) => group.id === id)!;
/** The same for one living thing in every park: parks file some under different scientific names. */
export const kindOf = (species: { group: string; common: string | null; scientific: string }) => `${species.group}:${titleOf(species).toLowerCase()}`;
