// Words that are clearly sexual on their own. Used where nobody marked a text: reference passages (ADR 063) and accepted
// agent text (ADR 005). Words that ordinary scenes use too ("thrust his sword") stay out.
const EXPLICIT = /\b(cocks?|dicks?|penis(es)?|puss(y|ies)|vagina[sl]?|clit(oris)?|nipples?|orgasm(s|ed|ic)?|cum(ming|med)?|semen|erections?|blowjobs?|masturbat\w*|fuck(ing|ed) (her|him|me|you)|ejaculat\w*|labia|genitals?|breasts?|thrust(s|ing)? (into|inside) (her|him|me))\b/i;

module.exports = { EXPLICIT };
