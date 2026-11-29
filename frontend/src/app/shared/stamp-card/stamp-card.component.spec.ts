import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StampCardComponent } from './stamp-card.component';
import { TicketStamp } from '../../core/attendee/attendee-progress.models';

describe('StampCardComponent', () => {
  let fixture: ComponentFixture<StampCardComponent>;

  const stamps: TicketStamp[] = [
    {
      checkpointId: 'b1',
      name: 'AWS Booth',
      location: 'A-1',
      type: 'BOOTH',
      parentId: null,
      visited: true,
      firstVisitedAt: '2026-11-20T01:00:00.000Z',
    },
    {
      checkpointId: 'b2',
      name: 'GDG Booth',
      location: 'A-2',
      type: 'BOOTH',
      parentId: null,
      visited: false,
      firstVisitedAt: null,
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [StampCardComponent] }).compileComponents();
    fixture = TestBed.createComponent(StampCardComponent);
  });

  function render(opts: { visited: number; total: number; compact?: boolean }) {
    fixture.componentRef.setInput('progress', {
      visitedCount: opts.visited,
      totalCount: opts.total,
      percent: opts.total ? Math.round((opts.visited / opts.total) * 100) : 0,
      completed: opts.total > 0 && opts.visited >= opts.total,
    });
    fixture.componentRef.setInput('stamps', stamps);
    fixture.componentRef.setInput('compact', opts.compact ?? false);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows "X of Y booths visited" and a matching bar width', () => {
    const el = render({ visited: 1, total: 2 });
    expect(el.querySelector('.progress-label')?.textContent).toContain('1 of 2 booths visited');
    expect((el.querySelector('.progress-fill') as HTMLElement).style.width).toBe('50%');
    expect(el.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('2');
  });

  it('renders one stamp per booth, marking visited ones', () => {
    const el = render({ visited: 1, total: 2 });
    const items = el.querySelectorAll('.stamp');
    expect(items.length).toBe(2);
    expect(items[0].classList.contains('visited')).toBe(true);
    expect(items[1].classList.contains('visited')).toBe(false);
  });

  it('hides the stamp grid in compact mode', () => {
    const el = render({ visited: 1, total: 2, compact: true });
    expect(el.querySelector('.stamp-grid')).toBeNull();
  });

  it('celebrates a completed card', () => {
    const el = render({ visited: 2, total: 2 });
    expect(el.querySelector('.progress-label')?.textContent).toContain('All 2 booths visited!');
  });

  it('separates Required for Certification and Optional Booths and computes eligibility', () => {
    const mixed: TicketStamp[] = [
      {
        checkpointId: 'req-1',
        name: 'Food Bazaar',
        location: 'Hall B',
        type: 'BOOTH',
        parentId: null,
        requiredForCertification: true,
        visited: true,
        firstVisitedAt: '2026-11-29T01:21:00.000Z',
      },
      {
        checkpointId: 'req-2',
        name: 'Tech Booth',
        location: 'Hall C',
        type: 'BOOTH',
        parentId: null,
        requiredForCertification: true,
        visited: false,
        firstVisitedAt: null,
      },
      {
        checkpointId: 'opt-1',
        name: 'Bubble Booth',
        location: 'Hall D',
        type: 'BOOTH',
        parentId: null,
        requiredForCertification: false,
        visited: true,
        firstVisitedAt: '2026-11-29T01:20:00.000Z',
      },
    ];

    fixture.componentRef.setInput('progress', {
      visitedCount: 2,
      totalCount: 3,
      percent: 67,
      completed: false,
      certification: {
        requiredVisitedCount: 1,
        requiredTotalCount: 2,
        requiredPercent: 50,
        hasRequiredBooths: true,
        eligible: false,
      },
    });
    fixture.componentRef.setInput('stamps', mixed);
    fixture.componentRef.setInput('compact', false);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const reqSection = el.querySelector('.passport-group--required');
    const optSection = el.querySelector('.passport-group--optional');
    expect(reqSection?.querySelectorAll('.stamp').length).toBe(2);
    expect(optSection?.querySelectorAll('.stamp').length).toBe(1);
    expect(el.querySelector('.cert-progress-label')?.textContent).toContain(
      '1 of 2 required booths completed',
    );
    expect(el.querySelector('.cert-status-pill')?.textContent).toContain('1 Required Remaining');

    // Complete second required booth -> eligible even if optional weren't counted
    fixture.componentRef.setInput('progress', {
      visitedCount: 3,
      totalCount: 3,
      percent: 100,
      completed: true,
      certification: {
        requiredVisitedCount: 2,
        requiredTotalCount: 2,
        requiredPercent: 100,
        hasRequiredBooths: true,
        eligible: true,
      },
    });
    fixture.detectChanges();
    expect(el.querySelector('.cert-status-pill')?.textContent).toContain(
      'Eligible for Certification',
    );
  });

  it('handles events with no required booths gracefully without blocking eligibility', () => {
    const el = render({ visited: 0, total: 2 });
    expect(el.querySelector('.cert-status-pill')?.textContent).toContain(
      'No Required Booths · Eligible',
    );
  });

  it('groups sub-booths under their parent booth without duplicating cards', () => {
    const withSub: TicketStamp[] = [
      {
        checkpointId: 'b1',
        name: 'Cloud Booth',
        location: 'Hall A',
        type: 'BOOTH',
        parentId: null,
        requiredForCertification: true,
        visited: false,
        firstVisitedAt: null,
      },
      {
        checkpointId: 'b1-sub',
        name: 'Cloud Demo Desk',
        location: 'Hall A - Table 2',
        type: 'BOOTH',
        parentId: 'b1',
        requiredForCertification: true,
        visited: true,
        firstVisitedAt: '2026-11-29T02:00:00.000Z',
      },
    ];

    fixture.componentRef.setInput('progress', {
      visitedCount: 1,
      totalCount: 2,
      percent: 50,
      completed: false,
      certification: {
        requiredVisitedCount: 1,
        requiredTotalCount: 2,
        requiredPercent: 50,
        hasRequiredBooths: true,
        eligible: false,
      },
    });
    fixture.componentRef.setInput('stamps', withSub);
    fixture.componentRef.setInput('compact', false);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.stamp').length).toBe(1);
    const subItems = el.querySelectorAll('.sub-booth-item');
    expect(subItems.length).toBe(1);
    expect(subItems[0].textContent).toContain('Cloud Demo Desk');
    expect(subItems[0].textContent).toContain('Completed');
  });
});
