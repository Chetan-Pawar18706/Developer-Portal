import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { UserAvatarComponent } from '../../../shared/components/user-avatar/user-avatar.component';

interface Feature {
  icon: string;
  title: string;
  description: string;
}

interface WorkflowStep {
  icon: string;
  role: string;
  title: string;
  description: string;
}

interface TeamMember {
  name: string;
  role: string;
  photo: string;
}

const FEATURES: readonly Feature[] = [
  {
    icon: 'forum',
    title: 'Client ↔ developer communication',
    description: 'Keep conversations beside the work they belong to, with internal notes kept private.',
  },
  {
    icon: 'assignment_turned_in',
    title: 'Requirements',
    description: 'Submit, review, approve or request changes with a visible decision trail.',
  },
  {
    icon: 'task_alt',
    title: 'Tasks and progress',
    description: 'Assign owners, move a board, log time and follow delivery in real time.',
  },
  {
    icon: 'bug_report',
    title: 'Issue tracking',
    description: 'Raise blockers, link them to tasks and drive every issue through to resolution.',
  },
  {
    icon: 'folder_shared',
    title: 'Secure files',
    description: 'Exchange briefs and deliverables, including internal-only uploads clients never see.',
  },
  {
    icon: 'bolt',
    title: 'Real-time updates',
    description: 'Socket-powered notifications keep the whole team aligned without refreshing.',
  },
];

const STEPS: readonly WorkflowStep[] = [
  {
    icon: 'business_center',
    role: 'Client',
    title: 'Share the need',
    description: 'Create a project, submit requirements and review what the team proposes.',
  },
  {
    icon: 'fact_check',
    role: 'PM',
    title: 'Plan and assign',
    description: 'Approve scope, break it into tasks and assign the right developer.',
  },
  {
    icon: 'code',
    role: 'Developer',
    title: 'Build and report',
    description: 'Update assigned tasks, log time, discuss blockers and upload deliverables.',
  },
];

const TECH_STACK: readonly string[] = [
  'Angular',
  'TypeScript',
  'Angular Material',
  'Node.js',
  'Express',
  'MongoDB',
  'Mongoose',
  'Zod',
  'Socket.IO',
  'Jest',
];

// Edit these placeholders with your own names, roles and photo URLs.
const TEAM: readonly TeamMember[] = [
  {
    name: 'Chetan Pawar',
    role: 'Project Manager',
    photo: 'https://i.pravatar.cc/160?img=12',
  },
  {
    name: 'Raghav Shastri',
    role: 'Lead Developer',
    photo: 'https://i.pravatar.cc/160?img=15',
  },
  {
    name: 'Your Name',
    role: 'Product Designer',
    photo: 'https://i.pravatar.cc/160?img=32',
  },
];

@Component({
  selector: 'app-about',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, MatIconModule, UserAvatarComponent],
  templateUrl: './about.component.html',
  styleUrl: './about.component.scss',
})
export class AboutComponent {
  private readonly auth = inject(AuthService);
  readonly isLoggedIn = this.auth.isLoggedIn;

  readonly features = FEATURES;
  readonly steps = STEPS;
  readonly techStack = TECH_STACK;
  readonly team = TEAM;

  readonly loginLabel = computed(() => (this.isLoggedIn() ? 'Open dashboard' : 'Login'));
  readonly loginRoute = computed(() => (this.isLoggedIn() ? '/dashboard' : '/auth/login'));
  readonly registerLabel = computed(() => (this.isLoggedIn() ? 'Your profile' : 'Register'));
  readonly registerRoute = computed(() => (this.isLoggedIn() ? '/profile' : '/auth/register'));
}
