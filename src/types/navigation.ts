export type DashboardDestination =
  | 'home'
  | 'assistant'
  | 'memory'
  | 'finance'
  | 'goals'
  | 'activity'
  | 'settings';

export interface NavigationItem {
  id: DashboardDestination;
  path: string;
  labelKey:
    | 'nav.home'
    | 'nav.assistant'
    | 'nav.memory'
    | 'nav.finance'
    | 'nav.goals'
    | 'nav.activity'
    | 'nav.settings';
  phaseStatus: 'active' | 'planned';
}
