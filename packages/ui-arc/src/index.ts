/**
 * Free Arc UI components (MIT, see LICENSE-ARC.md), unchanged from
 * https://uiarc.dev/r/*.json. Import "@cookcode/ui-arc/tokens.css" once.
 *
 * Avatar and AvatarGroup accept a `status` prop: CookCode never passes it,
 * because it has no real-time presence infrastructure.
 */
export { EmptyState, type EmptyStateProps } from './arc/empty-state/empty-state';
export { Badge, type BadgeProps, type BadgeTone, type BadgeSize, type BadgeColor } from './arc/badge/badge';
export { Avatar, type AvatarProps } from './arc/avatar/avatar';
export { AvatarGroup, type AvatarGroupProps, type AvatarGroupMember } from './arc/avatar-group/avatar-group';
export { ScrollArea, type ScrollAreaProps, type ScrollAreaEdges } from './arc/scroll-area/scroll-area';
export { ExpandingSearch, type ExpandingSearchProps, type ExpandingSearchItem } from './arc/expanding-search/expanding-search';
export { UsageMeter, type UsageMeterProps, type UsageMeterSegment } from './arc/usage-meter/usage-meter';
export { ArcProvider, type ArcProviderProps } from './arc/lib/arc-provider';
export { motionTokens } from './arc/lib/motion-tokens';
