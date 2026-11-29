// Shared community-report shape used by the CommunityReports component.
// (No synthetic mock data is shipped.)
export interface CommunityReport {
  id: string;
  user: {
    name: string;
    avatarUrl?: string;
  };
  locationName: string;
  signalStatus: 'Weak' | 'None' | 'Slow' | 'Good';
  description: string;
  timeAgo: string;
  votes: number;
}
