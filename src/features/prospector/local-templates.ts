import type { Business } from "@/types";
import type { MessageLang } from "@/data/countries";

/**
 * Abordagens prontas por idioma/variante, escritas e revisadas localmente (sem IA paga nem tradução automática).
 * pt-BR continua em generators.ts. Usam apenas dados reais do lead (nome, cidade, bairro, site) e o perfil do remetente.
 */
export type LocalLocale = "pt-PT" | "en-IE" | "fr-FR" | "it-IT" | "es-MX" | "es-ES";
export type LocalStyle = "curta" | "natural" | "comercial" | "curiosidade" | "direto";
type SenderProfile = { personalName: string; companyName: string };
type Texts = Record<LocalStyle, string>;

export const LOCAL_LOCALE_LABEL: Record<LocalLocale, string> = {
  "pt-PT": "Português (Portugal)",
  "en-IE": "English (Ireland)",
  "fr-FR": "Français (France)",
  "it-IT": "Italiano (Italia)",
  "es-MX": "Español (México)",
  "es-ES": "Español (España)",
};

/** Variante local para o idioma escolhido; null = português do Brasil (generators.ts). */
export function localLocaleFor(lang: MessageLang, country: string | null | undefined): LocalLocale | null {
  if (lang === "pt") return null;
  if (lang === "pt-PT") return "pt-PT";
  if (lang === "en") return "en-IE";
  if (lang === "fr") return "fr-FR";
  if (lang === "it") return "it-IT";
  return (country ?? "").toUpperCase() === "MX" ? "es-MX" : "es-ES";
}

type Kind = "beauty" | "food" | "health" | "auto" | "fitness" | "retail" | "generic";

/** Tipo de negócio pela categoria (aceita termos em pt, en, fr, it e es). */
function kindOf(category: string | null | undefined): Kind {
  const c = (category ?? "").toLocaleLowerCase();
  if (/barb|sal[aã]o|salon|beaut|belez|bellez|coiff|parrucch|peluquer|est[eé]tic(?!a automotiva)/.test(c)) return "beauty";
  if (/restaur|ristor|trattor|pizz|caf[eé]|bistro|boulang|panader|lanchon|aliment|hamburg|food|taquer/.test(c)) return "food";
  if (/cl[ií]ni|dent|odont|sa[uú]de|salud|sant[eé]|m[eé]dic|m[eé]dec|consult/.test(c)) return "health";
  if (/oficina|garage|garag|auto|mec[aâ]n|taller|officina|carross|ve[ií]cul|lava.?jato/.test(c)) return "auto";
  if (/gym|academia|fitness|pilates|crossfit|palestra|gimnas|sport/.test(c)) return "fitness";
  if (/shop|store|loja|tienda|negozio|boutique|magasin|mercad|retail|com[eé]rcio/.test(c)) return "retail";
  return "generic";
}

const POSSIBILITIES: Record<LocalLocale, Record<Kind, string>> = {
  "pt-PT": {
    beauty: "fotos, informações sobre os serviços, localização e marcações",
    food: "menu, fotos, localização e informações para encomendas",
    health: "especialidades, informações, localização e marcações",
    auto: "informações sobre os serviços, localização e formas de contacto",
    fitness: "modalidades, instalações, localização e formas de contacto",
    retail: "produtos, informações comerciais e canais de contacto",
    generic: "informações importantes, localização e formas de contacto",
  },
  "en-IE": {
    beauty: "photos, service details, location and bookings",
    food: "your menu, photos, location and ordering details",
    health: "your services, key information, location and appointments",
    auto: "service details, location and contact options",
    fitness: "classes, facilities, location and contact options",
    retail: "products, business information and contact channels",
    generic: "key information, location and contact options",
  },
  "fr-FR": {
    beauty: "des photos, la présentation des prestations, l'adresse et la prise de rendez-vous",
    food: "la carte, des photos, l'adresse et les informations pour commander",
    health: "les spécialités, les informations pratiques, l'adresse et la prise de rendez-vous",
    auto: "la présentation des services, l'adresse et les moyens de contact",
    fitness: "les activités, les installations, l'adresse et les moyens de contact",
    retail: "les produits, les informations pratiques et les moyens de contact",
    generic: "les informations essentielles, l'adresse et les moyens de contact",
  },
  "it-IT": {
    beauty: "foto, informazioni sui servizi, posizione e prenotazioni",
    food: "menù, foto, posizione e informazioni per gli ordini",
    health: "specialità, informazioni, posizione e prenotazioni",
    auto: "informazioni sui servizi, posizione e contatti",
    fitness: "attività, struttura, posizione e contatti",
    retail: "prodotti, informazioni commerciali e canali di contatto",
    generic: "informazioni principali, posizione e contatti",
  },
  "es-MX": {
    beauty: "fotos, información de los servicios, ubicación y citas",
    food: "menú, fotos, ubicación e información para pedidos",
    health: "especialidades, información, ubicación y citas",
    auto: "información de los servicios, ubicación y formas de contacto",
    fitness: "actividades, instalaciones, ubicación y formas de contacto",
    retail: "productos, información comercial y canales de contacto",
    generic: "información importante, ubicación y formas de contacto",
  },
  "es-ES": {
    beauty: "fotos, información de los servicios, ubicación y citas",
    food: "carta, fotos, ubicación e información para pedidos",
    health: "especialidades, información, ubicación y citas",
    auto: "información de los servicios, ubicación y formas de contacto",
    fitness: "actividades, instalaciones, ubicación y formas de contacto",
    retail: "productos, información comercial y canales de contacto",
    generic: "información importante, ubicación y formas de contacto",
  },
};

type Ctx = { sender: boolean; nome: string; name: string; company: string; intro: string; who: string; sig: string; city: string; local: string; noSite: boolean; possib: string };

const tail = (sig: string) => (sig ? `\n\n${sig}` : "");

function ctxFor(locale: LocalLocale, b: Business, profile?: SenderProfile): Ctx {
  const name = profile?.personalName.trim() ?? "";
  const company = profile?.companyName.trim() ?? "";
  const nameCompany: Record<LocalLocale, [string, string, string, string]> = {
    // [nome + empresa, só nome, só empresa, nenhum]
    "pt-PT": [`Chamo-me ${name}, da ${company}`, `Chamo-me ${name}`, `Falo em nome da ${company}`, "Trabalho na criação de sites"],
    "en-IE": [`My name is ${name}, from ${company}`, `My name is ${name}`, `I'm getting in touch on behalf of ${company}`, "I build websites for local businesses"],
    "fr-FR": [`Je m'appelle ${name}, de ${company}`, `Je m'appelle ${name}`, `Je vous contacte de la part de ${company}`, "Je crée des sites internet pour les commerces locaux"],
    "it-IT": [`Mi chiamo ${name}, di ${company}`, `Mi chiamo ${name}`, `La contatto per conto di ${company}`, "Mi occupo di creazione di siti web"],
    "es-MX": [`Me llamo ${name}, de ${company}`, `Me llamo ${name}`, `Le escribo de parte de ${company}`, "Me dedico a crear sitios web"],
    "es-ES": [`Me llamo ${name}, de ${company}`, `Me llamo ${name}`, `Le escribo de parte de ${company}`, "Me dedico a crear páginas web"],
  };
  const [both, onlyName, onlyCompany, none] = nameCompany[locale];
  const intro = name && company ? both : name ? onlyName : company ? onlyCompany : none;
  return {
    sender: !!(name || company),
    nome: b.name.trim(),
    name,
    company,
    intro,
    who: intro,
    sig: [name, company].filter(Boolean).join(" — "),
    city: b.city?.trim() ?? "",
    local: [b.neighborhood, b.city].filter((v) => v?.trim()).join(", "),
    noSite: !b.website,
    possib: POSSIBILITIES[locale][kindOf(b.category)],
  };
}

function firstTexts(locale: LocalLocale, c: Ctx): Texts {
  switch (locale) {
    case "pt-PT":
      return {
        curta: "Olá! Tudo bem? Procurei mais informações sobre a vossa empresa e não encontrei. Não têm um site?",
        natural: `Olá! Tudo bem? Estou a falar com alguém responsável pela ${c.nome}?`,
        comercial: `Boa tarde! Tudo bem? Estou a falar com o responsável pela ${c.nome}?`,
        curiosidade: `Olá! Tudo bem? Estou a falar com o responsável pela ${c.nome}? Tenho uma ideia específica para vocês.`,
        direto: `Olá! Tudo bem?\n\n${c.intro}. Vi o perfil da ${c.nome} e pensei numa forma de apresentar melhor o vosso negócio na internet.\n\nA ideia é um site profissional pensado para a ${c.nome}, com ${c.possib}, para facilitar que novos clientes vos conheçam e entrem em contacto.\n\nPosso mostrar-lhe uma pré-visualização de como ficaria, sem compromisso?`,
      };
    case "en-IE":
      return {
        curta: "Hi there! I was looking for more information about your business online and couldn't find a website. Do you have one?",
        natural: `Hi! Hope you're well. Am I speaking with someone who looks after ${c.nome}?`,
        comercial: `Good afternoon! Hope all is well. Could I speak with the person in charge of ${c.nome}?`,
        curiosidade: `Hi! Hope you're well. Am I speaking with the owner or manager of ${c.nome}? I have a specific idea for you.`,
        direto: `Hi! Hope you're well.\n\n${c.intro}. I came across ${c.nome} and thought there's a good opportunity to present your business better online.\n\nThe idea is a professional website built for ${c.nome}, with ${c.possib}, making it easier for new customers to find you and get in touch.\n\nWould you like me to show you a preview of how it could look, with no obligation?`,
      };
    case "fr-FR":
      return {
        curta: "Bonjour ! J'ai cherché plus d'informations sur votre établissement et je n'ai pas trouvé de site. Vous n'avez pas de site internet ?",
        natural: `Bonjour ! Suis-je bien en contact avec une personne responsable de ${c.nome} ?`,
        comercial: `Bonjour ! Pourrais-je échanger avec le ou la responsable de ${c.nome} ?`,
        curiosidade: `Bonjour ! Suis-je bien en contact avec le ou la responsable de ${c.nome} ? J'ai une idée précise pour vous.`,
        direto: `Bonjour !\n\n${c.intro}. J'ai vu la fiche de ${c.nome} et j'ai pensé à une façon de mieux présenter votre activité sur internet.\n\nL'idée est un site professionnel conçu pour ${c.nome}, avec ${c.possib}, pour aider de nouveaux clients à vous découvrir et à vous contacter.\n\nVoulez-vous que je vous montre un aperçu, sans engagement ?`,
      };
    case "it-IT":
      return {
        curta: "Buongiorno! Ho cercato più informazioni sulla vostra attività ma non ho trovato un sito. Non avete un sito web?",
        natural: `Buongiorno! Parlo con qualcuno che si occupa di ${c.nome}?`,
        comercial: `Buongiorno! Potrei parlare con il responsabile di ${c.nome}?`,
        curiosidade: `Buongiorno! Parlo con il responsabile di ${c.nome}? Ho un'idea specifica per voi.`,
        direto: `Buongiorno!\n\n${c.intro}. Ho visto la scheda di ${c.nome} e ho pensato a un modo per presentare meglio la vostra attività online.\n\nL'idea è un sito professionale pensato per ${c.nome}, con ${c.possib}, per aiutare nuovi clienti a conoscervi e a contattarvi.\n\nVuole che le mostri un'anteprima, senza impegno?`,
      };
    case "es-MX":
      return {
        curta: "¡Hola! Busqué más información sobre su negocio y no encontré una página web. ¿No tienen sitio web?",
        natural: `¡Hola! ¿Hablo con alguien encargado de ${c.nome}?`,
        comercial: `¡Buenas tardes! ¿Me podría comunicar con el encargado de ${c.nome}?`,
        curiosidade: `¡Hola! ¿Hablo con el encargado de ${c.nome}? Tengo una idea específica para ustedes.`,
        direto: `¡Hola!\n\n${c.intro}. Vi la ficha de ${c.nome} y pensé en una forma de presentar mejor su negocio en internet.\n\nLa idea es un sitio web profesional pensado para ${c.nome}, con ${c.possib}, para que nuevos clientes los conozcan y se pongan en contacto con ustedes fácilmente.\n\n¿Le muestro una vista previa de cómo quedaría, sin compromiso?`,
      };
    case "es-ES":
      return {
        curta: "¡Hola! He buscado más información sobre vuestro negocio y no he encontrado ninguna web. ¿No tenéis página web?",
        natural: `¡Hola! ¿Hablo con alguien responsable de ${c.nome}?`,
        comercial: `¡Buenas tardes! ¿Podría hablar con el responsable de ${c.nome}?`,
        curiosidade: `¡Hola! ¿Hablo con el responsable de ${c.nome}? Tengo una idea concreta para vosotros.`,
        direto: `¡Hola!\n\n${c.intro}. He visto la ficha de ${c.nome} y he pensado en una forma de presentar mejor vuestro negocio en internet.\n\nLa idea es una web profesional pensada para ${c.nome}, con ${c.possib}, para que nuevos clientes os conozcan y contacten con vosotros fácilmente.\n\n¿Le enseño una vista previa de cómo quedaría, sin compromiso?`,
      };
  }
}

function secondTexts(locale: LocalLocale, c: Ctx): Texts {
  const s = tail(c.sig);
  switch (locale) {
    case "pt-PT":
      return {
        curta: `Perfeito! ${c.who}. Estive a analisar a vossa presença online e tive uma ideia de como poderia ficar um site profissional para a ${c.nome}. Posso preparar uma pré-visualização específica para vocês, sem compromisso e sem qualquer custo. Posso enviar?${s}`,
        natural: `Ótimo! ${c.who}. Estive a conhecer melhor a ${c.nome}${c.local ? ` em ${c.local}` : ""}. ${c.noSite ? "Como não encontrei um site, tive uma ideia de como poderia ficar a vossa presença online." : "Vi o vosso site atual e tive algumas ideias para reforçar a vossa presença online."} Posso preparar uma pré-visualização sem compromisso para ver como ficaria. Envio?${s}`,
        comercial: `Perfeito, obrigado pela resposta! ${c.sender ? `${c.who} e crio` : "Crio"} sites para negócios locais${c.city ? ` em ${c.city}` : ""}.\n\nAnalisei a ${c.nome} e ${c.noSite ? "não encontrei um site associado ao vosso perfil" : "vi que o site atual pode ser modernizado e adaptado ao telemóvel"}. A ideia é um site rápido, fácil de encontrar nas pesquisas da zona e que leva o cliente diretamente ao vosso contacto.\n\nPosso preparar uma pré-visualização gratuita e sem compromisso para avaliar. Faz sentido enviar-lhe?${s}`,
        curiosidade: `Perfeito! ${c.who}. Estive a analisar a presença online da ${c.nome} e tive uma ideia específica para o vosso negócio${c.noSite ? " — sobretudo porque não encontrei um site" : ""}. Posso preparar uma pré-visualização de como ficaria um site profissional para a ${c.nome}. Não tem qualquer custo nem compromisso — é só para ver como poderia ficar e decidir se faz sentido. Posso enviar?${s}`,
        direto: `Perfeito! ${c.intro}. A proposta é criar um site profissional para a ${c.nome}, com ${c.possib}, de forma clara para quem procura este tipo de negócio na zona.\n\nAssim, o site ajuda novos clientes a encontrar as informações principais e a entrar em contacto convosco. Posso mostrar-lhe uma pré-visualização sem compromisso?${s}`,
      };
    case "en-IE":
      return {
        curta: `Great! ${c.who}. I was looking at your online presence and had an idea of how a professional website could look for ${c.nome}. I can put together a preview just for you, free of charge and with no obligation. Shall I send it on?${s}`,
        natural: `Lovely! ${c.who}. I was getting to know ${c.nome}${c.local ? ` in ${c.local}` : ""} a bit better. ${c.noSite ? "I couldn't find a website listed, so I had an idea of how your online presence could look." : "I had a look at your current website and had a few ideas to make your online presence even stronger."} I can prepare a no-obligation preview so you can see how it would look. Will I send it on?${s}`,
        comercial: `Perfect, thanks for getting back to me! ${c.sender ? `${c.who}, and I` : "I"} build websites for local businesses${c.city ? ` in ${c.city}` : ""}.\n\nI had a look at ${c.nome} and ${c.noSite ? "couldn't find a website linked to your listing" : "noticed your current website could be modernised and made mobile-friendly"}. The idea is a fast website that shows up well in local searches and brings customers straight to you.\n\nI can put together a free, no-obligation preview for you to review. Would it make sense for me to send it?${s}`,
        curiosidade: `Great! ${c.who}. I've been looking at ${c.nome}'s online presence and had a specific idea for your business${c.noSite ? " — mainly because I couldn't find a website listed" : ""}. I can prepare a preview of how a professional website for ${c.nome} could look. There's no cost and no obligation — it's just so you can see it and decide if it makes sense. Shall I send it?${s}`,
        direto: `Great! ${c.intro}. The proposal is a professional website for ${c.nome}, presenting ${c.possib} clearly for anyone looking for this kind of business in the area.\n\nThat way, the website helps new customers find the key information and get in touch with you. Can I show you a no-obligation preview?${s}`,
      };
    case "fr-FR":
      return {
        curta: `Parfait ! ${c.who}. J'ai regardé votre présence en ligne et j'ai eu une idée de ce que pourrait donner un site professionnel pour ${c.nome}. Je peux vous préparer un aperçu personnalisé, gratuit et sans engagement. Je vous l'envoie ?${s}`,
        natural: `Très bien ! ${c.who}. J'ai pris le temps de découvrir ${c.nome}${c.local ? ` à ${c.local}` : ""}. ${c.noSite ? "Comme je n'ai pas trouvé de site, j'ai eu une idée de ce que pourrait être votre présence en ligne." : "J'ai consulté votre site actuel et j'ai quelques idées pour renforcer votre présence en ligne."} Je peux vous préparer un aperçu sans engagement pour que vous voyiez le résultat. Je vous l'envoie ?${s}`,
        comercial: `Parfait, merci pour votre retour ! ${c.sender ? `${c.who}, et je` : "Je"} crée des sites pour les commerces locaux${c.city ? ` à ${c.city}` : ""}.\n\nJ'ai regardé ${c.nome} et ${c.noSite ? "je n'ai pas trouvé de site associé à votre fiche" : "votre site actuel pourrait être modernisé et adapté au mobile"}. L'idée est un site rapide, bien visible dans les recherches locales, qui amène les clients directement jusqu'à vous.\n\nJe peux vous préparer un aperçu gratuit et sans engagement. Est-ce que je vous l'envoie ?${s}`,
        curiosidade: `Parfait ! ${c.who}. J'ai étudié la présence en ligne de ${c.nome} et j'ai une idée précise pour votre activité${c.noSite ? " — surtout parce que je n'ai pas trouvé de site" : ""}. Je peux vous préparer un aperçu d'un site professionnel pour ${c.nome}. C'est gratuit et sans engagement : c'est simplement pour que vous voyiez le rendu et décidiez si cela vous intéresse. Je vous l'envoie ?${s}`,
        direto: `Parfait ! ${c.intro}. Je vous propose de créer un site professionnel pour ${c.nome}, qui présente ${c.possib} de façon claire pour les personnes qui recherchent ce type d'établissement dans le secteur.\n\nLe site aide ainsi de nouveaux clients à trouver les informations essentielles et à vous contacter. Puis-je vous montrer un aperçu, sans engagement ?${s}`,
      };
    case "it-IT":
      return {
        curta: `Perfetto! ${c.who}. Ho dato un'occhiata alla vostra presenza online e ho avuto un'idea di come potrebbe essere un sito professionale per ${c.nome}. Posso preparare un'anteprima su misura per voi, gratuita e senza impegno. Gliela invio?${s}`,
        natural: `Ottimo! ${c.who}. Ho dato un'occhiata più da vicino a ${c.nome}${c.local ? ` a ${c.local}` : ""}. ${c.noSite ? "Non avendo trovato un sito, ho avuto un'idea di come potrebbe essere la vostra presenza online." : "Ho visto il vostro sito attuale e ho qualche idea per rafforzare la vostra presenza online."} Posso preparare un'anteprima senza impegno per farle vedere il risultato. Gliela mando?${s}`,
        comercial: `Perfetto, grazie per la risposta! ${c.sender ? `${c.who}, e realizzo` : "Realizzo"} siti per attività locali${c.city ? ` a ${c.city}` : ""}.\n\nHo analizzato ${c.nome} e ${c.noSite ? "non ho trovato un sito collegato alla vostra scheda" : "il sito attuale potrebbe essere rinnovato e ottimizzato per smartphone"}. L'idea è un sito veloce, ben visibile nelle ricerche in zona, che porti i clienti direttamente a contattarvi.\n\nPosso preparare un'anteprima gratuita e senza impegno da valutare. Ha senso che gliela invii?${s}`,
        curiosidade: `Perfetto! ${c.who}. Ho analizzato la presenza online di ${c.nome} e ho un'idea specifica per la vostra attività${c.noSite ? " — soprattutto perché non ho trovato un sito" : ""}. Posso preparare un'anteprima di come potrebbe essere un sito professionale per ${c.nome}. Non ha alcun costo né impegno: è solo per vedere il risultato e decidere se ha senso. Gliela invio?${s}`,
        direto: `Perfetto! ${c.intro}. La proposta è creare un sito professionale per ${c.nome}, che presenti ${c.possib} in modo chiaro per chi cerca questo tipo di attività in zona.\n\nCosì il sito aiuta nuovi clienti a trovare le informazioni principali e a contattarvi. Posso mostrarle un'anteprima senza impegno?${s}`,
      };
    case "es-MX":
      return {
        curta: `¡Perfecto! ${c.who}. Estuve revisando su presencia en línea y tuve una idea de cómo podría verse un sitio web profesional para ${c.nome}. Puedo prepararles una vista previa personalizada, gratis y sin compromiso. ¿Se la envío?${s}`,
        natural: `¡Qué bien! ${c.who}. Estuve revisando con calma la ficha de ${c.nome}${c.local ? ` en ${c.local}` : ""}. ${c.noSite ? "Como no encontré un sitio web, tuve una idea de cómo podría verse su presencia en línea." : "Revisé su sitio web actual y tengo algunas ideas para fortalecer su presencia en línea."} Puedo preparar una vista previa sin compromiso para que vean cómo quedaría. ¿Se la mando?${s}`,
        comercial: `¡Perfecto, gracias por responder! ${c.sender ? `${c.who}, y hago` : "Hago"} sitios web para negocios locales${c.city ? ` en ${c.city}` : ""}.\n\nRevisé ${c.nome} y ${c.noSite ? "no encontré un sitio web vinculado a su ficha" : "su sitio actual se podría modernizar y adaptar al celular"}. La idea es un sitio rápido, que aparezca bien en las búsquedas de la zona y lleve a los clientes directo a contactarlos.\n\nPuedo armar una vista previa gratuita y sin compromiso para que la evalúen. ¿Le parece si se la envío?${s}`,
        curiosidade: `¡Perfecto! ${c.who}. Estuve analizando la presencia en línea de ${c.nome} y tengo una idea específica para su negocio${c.noSite ? " — sobre todo porque no encontré un sitio web" : ""}. Puedo preparar una vista previa de cómo se vería un sitio web profesional para ${c.nome}. No tiene ningún costo ni compromiso: es solo para que vean cómo podría quedar y decidan si les conviene. ¿Se la envío?${s}`,
        direto: `¡Perfecto! ${c.intro}. La propuesta es crear un sitio web profesional para ${c.nome}, con ${c.possib}, presentado de forma clara para quienes buscan este tipo de negocio en la zona.\n\nAsí, el sitio ayuda a nuevos clientes a encontrar la información principal y a ponerse en contacto con ustedes. ¿Le muestro una vista previa sin compromiso?${s}`,
      };
    case "es-ES":
      return {
        curta: `¡Perfecto! ${c.who}. He estado viendo vuestra presencia online y he tenido una idea de cómo podría quedar una web profesional para ${c.nome}. Puedo prepararos una vista previa personalizada, gratis y sin compromiso. ¿Os la envío?${s}`,
        natural: `¡Genial! ${c.who}. He estado revisando con calma la ficha de ${c.nome}${c.local ? ` en ${c.local}` : ""}. ${c.noSite ? "Como no he encontrado una web, he tenido una idea de cómo podría quedar vuestra presencia online." : "He visto vuestra web actual y tengo algunas ideas para reforzar vuestra presencia online."} Puedo preparar una vista previa sin compromiso para que veáis cómo quedaría. ¿Os la mando?${s}`,
        comercial: `¡Perfecto, gracias por responder! ${c.sender ? `${c.who}, y creo` : "Creo"} páginas web para negocios locales${c.city ? ` en ${c.city}` : ""}.\n\nHe revisado ${c.nome} y ${c.noSite ? "no he encontrado una web asociada a vuestra ficha" : "la web actual se podría modernizar y adaptar al móvil"}. La idea es una web rápida, bien posicionada en las búsquedas de la zona, que lleve a los clientes directamente a contactar con vosotros.\n\nPuedo preparar una vista previa gratuita y sin compromiso para que la valoréis. ¿Tiene sentido que os la envíe?${s}`,
        curiosidade: `¡Perfecto! ${c.who}. He estado analizando la presencia online de ${c.nome} y tengo una idea concreta para vuestro negocio${c.noSite ? " — sobre todo porque no he encontrado ninguna web" : ""}. Puedo prepararos una vista previa de cómo quedaría una web profesional para ${c.nome}. No tiene ningún coste ni compromiso: es solo para que veáis cómo podría quedar y decidáis si os encaja. ¿Os la envío?${s}`,
        direto: `¡Perfecto! ${c.intro}. La propuesta es crear una web profesional para ${c.nome}, con ${c.possib}, presentada de forma clara para quien busca este tipo de negocio en la zona.\n\nAsí, la web ayuda a nuevos clientes a encontrar la información principal y a contactar con vosotros. ¿Le enseño una vista previa sin compromiso?${s}`,
      };
  }
}

/** Abertura (etapa 1) e apresentação (etapa 2) prontas no idioma/variante pedidos. */
export function buildLocalizedMessages(locale: LocalLocale, business: Business, profile?: SenderProfile) {
  const c = ctxFor(locale, business, profile);
  return { first: firstTexts(locale, c), second: secondTexts(locale, c) };
}
