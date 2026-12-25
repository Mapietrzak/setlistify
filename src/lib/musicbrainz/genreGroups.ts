/**
 * MusicBrainz has hundreds of very specific genres, so fold them into a few that make good playlists.
 * The first match wins, so "latin trap" is Latin and "emo rap" is hip-hop.
 */
const GROUPS: [name: string, pattern: RegExp][] = [
  [
    'Latin',
    /latin|reggaeton|bachata|salsa|cumbia|mexican|corrido|norteñ|mariachi|ranchera|merengue|dembow|bossa nova|\bmpb\b|samba|sertanejo|tropic[aá]lia/,
  ],
  ['Metal', /metal|deathcore|djent|grindcore/],
  ['Hip-hop', /hip[ -]hop|\brap\b(?! rock)|\btrap\b|\bdrill\b|boom bap|crunk|horrorcore|\bgrime\b|phonk|\brage\b/],
  ['R&B and soul', /r&b|\brnb\b|\bsoul\b|\bfunk\b(?! rock)|motown|quiet storm|new jack swing|gospel/],
  ['K-pop and J-pop', /\b[kj]-?(pop|rock)\b|city pop/],
  ['Country and Americana', /country|americana|bluegrass|red dirt/],
  ['Punk and emo', /(?<!post-|post )punk|\bemo\b|hardcore|screamo|easycore|swancore/],
  ['Folk', /folk|singer-songwriter/],
  [
    'Indie and alternative',
    /indie|alternative|shoegaze|dream pop|bedroom pop|grunge|post-punk|post punk|post-rock|britpop|slowcore|doomgaze|\blo-fi\b/,
  ],
  ['Reggae and ska', /reggae|\bska\b|dancehall|\bdub\b/],
  ['Afrobeats', /afrobeat|amapiano|highlife/],
  [
    'Electronic',
    /electronica?\b|\belectro\b|house|techno|trance|\bedm\b|dubstep|drum and bass|jungle|\bidm\b|ambient(?! pop)|downtempo|trip[ -]hop|uk garage|big beat|breakbeat|future bass|synthwave|vaporwave|chillwave|eurodance|disco|\bclub\b|\bdance\b(?![ -]pop)/,
  ],
  ['Jazz', /jazz|bebop|\bswing\b/],
  ['Pop', /pop\b/],
  ['Rock', /rock|new wave/],
  ['Blues', /blues/],
  ['Classical and soundtracks', /classical|orchestral|\bopera\b|baroque|soundtrack|film score/],
];

export interface Tag {
  name: string;
  /** How many people agree, less those who don't. */
  count: number;
}

/** The group most of an artist's tags point to, or null if none of them is a genre. */
export function genreGroup(tags: Tag[]): string | null {
  const votes = new Map<string, number>();
  for (const { name, count } of tags) {
    const group = count > 0 && GROUPS.find(([, pattern]) => pattern.test(name.toLowerCase()))?.[0];
    if (group) votes.set(group, (votes.get(group) ?? 0) + count);
  }
  return [...votes].reduce<[string | null, number]>((best, vote) => (vote[1] > best[1] ? vote : best), [null, 0])[0];
}
