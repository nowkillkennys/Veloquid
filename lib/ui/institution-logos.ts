// TypeScript port of ui/institution-logos.js (window.veloquidInstitutionLogo).
// Keep the table, aliases and matching in step with the legacy file.
const logos: Record<string, string> = {barclays:'png',halifax:'png',lloyds:'png',nationwide:'png',starlingbank:'png',hsbc:'png',metrobank:'png',natwest:'png',tsb:'png',santander:'png','capital-one':'png',aqua:'png',very:'png','jd-williams':'png',octopus:'png',apple:'png',monzo:'logo.svg'};
const aliases: [string, string][] = [['monzo','monzo'],['barclay','barclays'],['halifax','halifax'],['lloyds','lloyds'],['nationwide','nationwide'],['starling','starlingbank'],['hsbc','hsbc'],['metro','metrobank'],['natwest','natwest'],['tsb','tsb'],['santander','santander'],['capitalone','capital-one'],['aqua','aqua'],['newday','aqua'],['very','very'],['jdwilliams','jd-williams'],['octopus','octopus'],['apple','apple']];
const path = (key: string) => '/assets/institution-' + key + (logos[key] === 'logo.svg' ? '-logo.svg' : '.png');

export function institutionLogo(value: string | null | undefined): string | null {
  const text = String(value || '');
  const normalised = text.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!normalised) return null;
  if (logos[text]) return path(text);
  const hit = aliases.find(([alias]) => normalised.startsWith(alias));
  return hit ? path(hit[1]) : null;
}
