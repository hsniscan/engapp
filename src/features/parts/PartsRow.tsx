// "Cümle yapısı" in the lists of other ways to study (/study and /study/more).
import { useTranslation } from 'react-i18next';
import { ListRow } from '@/ui';
import { PARTS_HREF } from './links';

export function PartsRow() {
  const { t } = useTranslation();
  return (
    <ListRow
      to={PARTS_HREF}
      gutter="page"
      testId="study-parts"
      title={t('partsStudy.title')}
      description={t('partsStudy.row')}
    />
  );
}
