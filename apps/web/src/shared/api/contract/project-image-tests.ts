import { DEFAULT_PROJECT_IMAGE_FOCAL, MAX_PROJECT_IMAGE_BYTES } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import type { HttpApiClient } from '../http-api-client';
import { expectProblem, type Clients } from './helpers';

const CODE = 'ctr-img';

/** A real 12 x 8 RGB PNG (generated, no photo): every decoder, the browser's and the server's, can open it. */
const PNG_12x8 =
  'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAA6ElEQVR42gXBsQoAEQAAUN9gvkEpi0UxMZ5BKYtFMTEyqCuLxeAjfISPvPcARPhBlCDOkJLo1cg65AOKGZWG6kDfQhNAgR9BieBMKCleLawTPoiYRWmiDvEtMQE0+DGUGM6MkubVxjrjg4nZlGbqMN8yE8CEn0RJ4iwpmV6drEs+pJhTaamO9K00Aez46ZR0zrqS/dXduu5Dj7mX1uvo3+oTwI2fTcnmbCu5X72t2z7smHdpu479rT0BPPg5lBzOjpLn1ce648OJ+ZR26jjfOhPAi59LyeXsKnlffa27PtyYb2m3jvutO39wiF9BgYtxtAAAAABJRU5ErkJggg==';

const pngFile = (name = 'site.png'): File =>
  new File([Uint8Array.from(atob(PNG_12x8), (c) => c.charCodeAt(0))], name, {
    type: 'image/png',
  });

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The query values of a photo url. */
const queryOf = (url: string) => new URL(url, 'http://localhost').searchParams;

async function memberIds(...clients: HttpApiClient[]): Promise<string[]> {
  return Promise.all(clients.map(async (c) => (await c.getMe()).id));
}

function describeRefusals(clients: Clients, project: () => string): void {
  const { admin } = clients;

  it('refuses a photo over 5 MB (413), not an image (415) and an unreadable one (422), with a sentence', async () => {
    const before = (await admin.getProject(project())).image;
    const cases: [File, number, string, string][] = [
      [
        new File([new Uint8Array(MAX_PROJECT_IMAGE_BYTES + 1)], 'big.png', { type: 'image/png' }),
        413,
        'PAYLOAD_TOO_LARGE',
        'PROJECT_IMAGE_TOO_LARGE',
      ],
      [
        new File(['GIF89a, not allowed'], 'a.gif', { type: 'image/gif' }),
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'PROJECT_IMAGE_TYPE_NOT_ALLOWED',
      ],
      [
        new File(['plain text renamed'], 'renamed.png', { type: 'image/png' }),
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'PROJECT_IMAGE_TYPE_NOT_ALLOWED',
      ],
      [
        new File([new Uint8Array([...PNG_SIGNATURE, 1, 2, 3, 4, 5, 6, 7, 8])], 'broken.png', {
          type: 'image/png',
        }),
        422,
        'IMAGE_INVALID',
        'PROJECT_IMAGE_UNREADABLE',
      ],
    ];
    for (const [file, status, code, rule] of cases) {
      const error = await expectProblem(
        admin.uploadProjectImage(project(), file),
        status,
        code,
        rule,
      );
      expect(error.problem?.detail?.trim(), `${file.name} has no sentence`).toBeTruthy();
    }
    expect((await admin.getProject(project())).image).toEqual(before);
  });
}

function describeChanges(clients: Clients, project: () => string): void {
  const { admin, tm, engineer, viewer } = clients;

  it('only admins change the photo', async () => {
    for (const client of [tm, engineer, viewer]) {
      await expectProblem(client.uploadProjectImage(project(), pngFile()), 403, 'FORBIDDEN');
      await expectProblem(
        client.updateProjectImageFocal(project(), { focalX: 0.1, focalY: 0.1 }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(client.deleteProjectImage(project()), 403, 'FORBIDDEN');
    }
  });

  it('moves the focal point; the bytes and urls stay', async () => {
    const before = (await admin.getProject(project())).image;
    const moved = await admin.updateProjectImageFocal(project(), { focalX: 0.25, focalY: 0.75 });
    expect(moved).toMatchObject({ focalX: 0.25, focalY: 0.75, url: before?.url });
    expect(moved.thumbUrl).toBe(before?.thumbUrl);
    await expectProblem(
      admin.updateProjectImageFocal(project(), { focalX: 1.5, focalY: 0.5 }),
      400,
      'VALIDATION_FAILED',
    );
  });

  it('a replaced photo gets new urls (cache busting) and the default focal point', async () => {
    const before = (await admin.getProject(project())).image;
    const replaced = await admin.uploadProjectImage(project(), pngFile('again.png'));
    expect(replaced.url).not.toBe(before?.url);
    expect(queryOf(replaced.url).get('v')).not.toBe(queryOf(before?.url ?? '').get('v'));
    expect(replaced).toMatchObject(DEFAULT_PROJECT_IMAGE_FOCAL);
  });

  it('removes the photo', async () => {
    await admin.deleteProjectImage(project());
    expect((await admin.getProject(project())).image).toBeNull();
    await expectProblem(viewer.getProjectImage(project()), 404, 'NOT_FOUND');
    await expectProblem(admin.deleteProjectImage(project()), 404, 'NOT_FOUND');
  });

  it('deleting the project deletes its photo', async () => {
    await admin.uploadProjectImage(project(), pngFile());
    await admin.deleteProject(project());
    await expectProblem(admin.getProjectImage(project()), 404, 'NOT_FOUND');
  });
}

/** The project photo (D43): admins set it, members read it, refusals say why. Leaves no project behind. */
export function describeProjectImage(clients: Clients): void {
  const { admin, tm, engineer, viewer } = clients;
  let projectId = '';
  const project = () => projectId;

  describe('project photo', () => {
    it('a new project has no photo', async () => {
      const created = await admin.createProject({ code: CODE, name: 'Photo project' });
      projectId = created.id;
      expect(created.image).toBeNull();
      await expectProblem(admin.getProjectImage(projectId), 404, 'NOT_FOUND');
      await expectProblem(
        admin.updateProjectImageFocal(projectId, { focalX: 0.2, focalY: 0.2 }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(admin.deleteProjectImage(projectId), 404, 'NOT_FOUND');
    });

    it('an admin uploads it; every project shape carries the same versioned same-origin urls', async () => {
      const image = await admin.uploadProjectImage(projectId, pngFile());
      // Never enlarged: the banner of a 12 x 8 upload is 12 x 8.
      expect(image).toMatchObject({ width: 12, height: 8, ...DEFAULT_PROJECT_IMAGE_FOCAL });
      expect(image.url.startsWith(`/api/projects/${encodeURIComponent(projectId)}/image?`)).toBe(
        true,
      );
      expect(queryOf(image.url).get('size')).toBe('banner');
      expect(queryOf(image.thumbUrl).get('size')).toBe('thumb');
      expect(queryOf(image.url).get('v')).toBeTruthy();
      expect((await admin.getProject(projectId)).image).toEqual(image);
      const listed = (await admin.listProjects()).items.find((p) => p.id === projectId);
      expect(listed?.image).toEqual(image);
      const row = (await admin.listAdminProjects()).items.find((p) => p.id === projectId);
      expect(row?.image).toEqual(image);
    });

    it('members read both renditions as images; other users get 404', async () => {
      await admin.setProjectMembers(projectId, { userIds: await memberIds(engineer, viewer) });
      for (const size of ['banner', 'thumb'] as const) {
        const blob = await viewer.getProjectImage(projectId, size);
        expect(blob.size).toBeGreaterThan(0);
        expect(blob.type.startsWith('image/')).toBe(true);
      }
      await expectProblem(tm.getProjectImage(projectId), 404, 'NOT_FOUND');
    });

    describeRefusals(clients, project);
    describeChanges(clients, project);
  });
}
