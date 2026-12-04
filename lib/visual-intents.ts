// Visual-intent detection for the tutor chat route.
//
// Only explicit requests for a flowchart, mindmap, diagram, or picture count. Words that mean
// "explain" (for example Hindi "samjhao" or Tamil "vilakku") must NOT trigger a visual, because a
// visual tool call replaces the text explanation the learner asked for.

const EXPLICIT_VISUAL_REQUEST = /\bvisuali[sz](?:e|ation|ing)?\b|\b(?:show|draw|make|create|generate)\b.{0,50}\b(?:visual|diagram|flowchart|mindmap|picture|illustration)\b|\b(?:can|could|may)\s+i\s+(?:see|view)\s+(?:it|that|this)\b|\bshow\s+me\s+how\b|\bmake\b.{0,20}\binteractive\b|\b(?:visual|diagram|flowchart|mindmap)\b.{0,30}\b(?:help|better|easier)\b|(?:visual|diagram|flowchart|mindmap).{0,30}(?:dikhao|dikhaiye|banao)|(?:dikhao|dikhaiye).{0,30}(?:visual|diagram|flowchart|mindmap)|(?:दिखा(?:ओ|एँ|ए|ना)?|चित्र.*(?:बना|दिखा)|आरेख|வரைபடம்|காட்டு|காட்சியாக)/iu;
const VISUAL_REQUEST_NEGATION = /\b(?:don'?t|do not|without|avoid|no)\b.{0,40}\b(?:visual|diagram|flowchart|mindmap)\b/i;

export function isExplicitVisualRequestText(text: string): boolean {
  return EXPLICIT_VISUAL_REQUEST.test(text) && !VISUAL_REQUEST_NEGATION.test(text);
}
