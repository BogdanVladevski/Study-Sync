import { Component, computed, input } from '@angular/core';
import { Member } from '../../../core/availability/availability.model';

interface MemberRow {
  member: Member;
  isMe: boolean;
  filledIn: boolean;
  initials: string;
}

/**
 * Who's in the group and who has filled in the current week.
 * Members who haven't filled in are shown as "Not filled in", not as busy,
 * so the group knows whose availability is still missing.
 */
@Component({
  selector: 'app-member-list',
  templateUrl: './member-list.html',
  styleUrl: './member-list.scss',
})
export class MemberList {
  readonly members = input.required<Member[]>();
  readonly slotsByMember = input.required<ReadonlyMap<string, ReadonlySet<number>>>();
  /** My member id, to mark "(you)" and list me first. */
  readonly myMemberId = input<string | null>(null);

  protected readonly rows = computed<MemberRow[]>(() =>
    this.members()
      .map((member) => ({
        member,
        isMe: member.id === this.myMemberId(),
        filledIn: (this.slotsByMember().get(member.id)?.size ?? 0) > 0,
        initials: initialsOf(member.displayName),
      }))
      .sort((a, b) => Number(b.isMe) - Number(a.isMe)),
  );

  protected readonly filledCount = computed(() => this.rows().filter((r) => r.filledIn).length);
}

/** "Ana Petrova" -> "AP", "bogdan" -> "B". */
function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}
