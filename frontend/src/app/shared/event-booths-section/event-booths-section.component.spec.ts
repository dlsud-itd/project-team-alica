import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  BoothCheckpointItem,
  EventBoothsSectionComponent,
  groupBoothCheckpoints,
} from './event-booths-section.component';

const SAMPLE_CHECKPOINTS: BoothCheckpointItem[] = [
  {
    id: 'gate-1',
    name: 'Main Gate',
    location: 'North Lobby',
    type: 'MAIN_ENTRY',
    allowMultipleScans: false,
    requireMainEntry: false,
    parentId: null,
  },
  {
    id: 'ses-1',
    name: 'Opening Keynote',
    location: 'Main Hall',
    type: 'SESSION',
    allowMultipleScans: false,
    requireMainEntry: true,
    parentId: null,
  },
  {
    id: 'booth-b',
    name: 'Zebra Robotics Booth',
    location: 'Hall B-04',
    type: 'BOOTH',
    allowMultipleScans: true,
    requireMainEntry: true,
    parentId: null,
  },
  {
    id: 'booth-a',
    name: 'AWS Cloud Station',
    location: 'Hall A-12',
    type: 'BOOTH',
    allowMultipleScans: true,
    requireMainEntry: false,
    parentId: null,
  },
  {
    id: 'sub-a1',
    name: 'Serverless Demo',
    location: 'Table 2',
    type: 'BOOTH',
    allowMultipleScans: true,
    requireMainEntry: false,
    parentId: 'booth-a',
  },
];

describe('EventBoothsSectionComponent', () => {
  let fixture: ComponentFixture<EventBoothsSectionComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EventBoothsSectionComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(EventBoothsSectionComponent);
  });

  it('filters to BOOTH items only and nests sub-booths alphabetically', () => {
    const groups = groupBoothCheckpoints(SAMPLE_CHECKPOINTS);
    expect(groups.map((g) => g.booth.name)).toEqual(['AWS Cloud Station', 'Zebra Robotics Booth']);
    expect(groups[0].children.map((c) => c.name)).toEqual(['Serverless Demo']);
    expect(groups[1].children).toEqual([]);
  });

  it('hides the section when no booths exist and showEmpty is false', () => {
    fixture.componentRef.setInput('checkpoints', [SAMPLE_CHECKPOINTS[0], SAMPLE_CHECKPOINTS[1]]);
    fixture.componentRef.setInput('showEmpty', false);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.booths-section')).toBeNull();
  });

  it('shows empty state and Manage in Stations link when showEmpty is true', () => {
    fixture.componentRef.setInput('checkpoints', []);
    fixture.componentRef.setInput('showEmpty', true);
    fixture.componentRef.setInput('manageLink', '../stations');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No booths yet');
    expect(el.querySelector('a.btn-section-manage')?.textContent?.trim()).toBe('Manage in Stations');
  });

  it('renders booth name, location, nested sub-booths, and Requires gate entry note', () => {
    fixture.componentRef.setInput('checkpoints', SAMPLE_CHECKPOINTS);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('AWS Cloud Station');
    expect(el.textContent).toContain('Hall A-12');
    expect(el.textContent).toContain('Serverless Demo');
    expect(el.textContent).toContain('Table 2');
    expect(el.textContent).toContain('Zebra Robotics Booth');
    expect(el.textContent).toContain('Requires gate entry');
    expect(el.textContent).not.toContain('Main Gate');
    expect(el.textContent).not.toContain('Opening Keynote');
  });
});
