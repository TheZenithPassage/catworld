import type { CatsTranslations } from '../../core/i18n/translations/cats.translations';

import type { CatIntakeReviewField } from './cat-intake-models';

interface CatIntakeFieldLabels {
  birth: string;
  foodDetail: string;
  vaccineEvidence: string;
}

export function catIntakeFieldLabel(
  key: CatIntakeReviewField,
  cats: CatsTranslations,
  labels: CatIntakeFieldLabels,
): string {
  switch (key) {
    case 'profilePhoto':
      return cats.photo.label;
    case 'litterDetail':
      return cats.form.catalogNames.litterDetail;
    case 'birthDate':
    case 'birthYear':
      return labels.birth;
    case 'foodDetail':
    case 'vaccineEvidence':
      return labels[key];
    default:
      return cats.form[key];
  }
}
