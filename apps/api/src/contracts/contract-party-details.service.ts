import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CONTRACT_PARTY_FIELD_REGISTRY,
  CONTRACT_PARTY_PERSONAL_FIELDS,
  CONTRACT_PARTY_SENSITIVE_FIELDS,
  type ContractPartyDetails,
  type ContractPartyDetailsInput,
  type ContractPartyField,
  EDITABLE_STATUSES,
} from '@esports/shared';
import { and, eq } from 'drizzle-orm';
import type { TenantContext } from '../authz/context.js';
import { coversRecord } from '../finance/scope.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, Errors } from '../common/errors.js';
import { type Env, ENV } from '../config/env.js';
import { DB, type Database, type DbOrTx } from '../db/client.js';
import { contractPartyDetails, contracts } from '../db/schema-contracts.js';
import { SecretBox } from '../integrations/secret-box.js';
import type { LoadedContract } from './contracts.service.js';

type DetailRow = typeof contractPartyDetails.$inferSelect;

const emptyDetails = (): ContractPartyDetails => ({});

@Injectable()
export class ContractPartyDetailsService {
  private readonly logger = new Logger('ContractPartyDetails');
  private readonly box: SecretBox;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) env: Env,
    private readonly audit: AuditService,
  ) {
    this.box = new SecretBox({
      encryptionKey: env.DOCUMENT_ENCRYPTION_KEY,
      sessionSecret: env.SESSION_SECRET,
      purpose: 'contract-party-details',
    });
  }

  private aad(organizationId: string, contractId: string, group: 'personal' | 'sensitive') {
    return `contract-party-details:${organizationId}:${contractId}:${group}`;
  }

  private async row(organizationId: string, contractId: string, db: DbOrTx = this.db) {
    const [row] = await db
      .select()
      .from(contractPartyDetails)
      .where(
        and(
          eq(contractPartyDetails.organizationId, organizationId),
          eq(contractPartyDetails.contractId, contractId),
        ),
      );
    return row ?? null;
  }

  private open(row: DetailRow | null, organizationId: string, contractId: string) {
    if (!row) return { personal: emptyDetails(), sensitive: emptyDetails() };
    try {
      return {
        personal: row.personalData
          ? this.box.open<ContractPartyDetails>(
              row.personalData,
              this.aad(organizationId, contractId, 'personal'),
            )
          : emptyDetails(),
        sensitive: row.sensitiveData
          ? this.box.open<ContractPartyDetails>(
              row.sensitiveData,
              this.aad(organizationId, contractId, 'sensitive'),
            )
          : emptyDetails(),
      };
    } catch {
      this.logger.error(`Party details for contract ${contractId} could not be decrypted`);
      throw new AppError('internal_error', 500, 'Stored party details could not be read');
    }
  }

  private async details(organizationId: string, contractId: string) {
    const row = await this.row(organizationId, contractId);
    return this.open(row, organizationId, contractId);
  }

  private async requireVisible(ctx: TenantContext, c: LoadedContract) {
    const visible =
      coversRecord(ctx.access, 'contracts.view', c.team) ||
      coversRecord(ctx.access, 'contracts.approve', c.team);
    if (!visible) throw Errors.notFound('Contract');
  }

  private canEdit(ctx: TenantContext, c: LoadedContract) {
    return (
      coversRecord(ctx.access, 'contracts.edit', c.team) ||
      (c.row.createdByUserId === ctx.user.id &&
        coversRecord(ctx.access, 'contracts.create', c.team))
    );
  }

  private requireSensitiveAccess(ctx: TenantContext, c: LoadedContract) {
    if (!coversRecord(ctx.access, 'contracts.view_party_sensitive', c.team))
      throw Errors.forbidden();
  }

  /** Personal values are available to contract viewers; sensitive values are always masked here. */
  async get(ctx: TenantContext, c: LoadedContract) {
    await this.requireVisible(ctx, c);
    const details = await this.details(ctx.organizationId, c.row.id);
    await this.audit.fromCtx(
      ctx,
      'contract.party_details_viewed',
      { type: 'contract', id: c.row.id },
      { number: c.row.number },
    );
    return {
      personal: details.personal,
      sensitive: Object.fromEntries(
        CONTRACT_PARTY_SENSITIVE_FIELDS.map((field) => [
          field,
          details.sensitive[field] ? this.mask(field, details.sensitive[field]!) : null,
        ]),
      ) as Partial<Record<ContractPartyField, string | null>>,
    };
  }

  /** Merges a validated patch, keeping the personal and sensitive ciphertexts separate. */
  async update(ctx: TenantContext, c: LoadedContract, input: ContractPartyDetailsInput) {
    if (!this.canEdit(ctx, c)) throw Errors.forbidden();
    if (!EDITABLE_STATUSES.includes(c.row.status as (typeof EDITABLE_STATUSES)[number])) {
      throw Errors.conflict('contract_not_editable', 'This contract can no longer be edited');
    }
    const fields = Object.keys(input) as ContractPartyField[];
    if (fields.some((field) => CONTRACT_PARTY_FIELD_REGISTRY[field].group === 'sensitive')) {
      this.requireSensitiveAccess(ctx, c);
    }

    await this.db.transaction(async (tx) => {
      const [lockedContract] = await tx
        .select({
          status: contracts.status,
          teamId: contracts.teamId,
          createdByUserId: contracts.createdByUserId,
        })
        .from(contracts)
        .where(and(eq(contracts.organizationId, ctx.organizationId), eq(contracts.id, c.row.id)))
        .for('update');
      if (!lockedContract) throw Errors.notFound('Contract');
      if (
        lockedContract.teamId !== c.row.teamId ||
        lockedContract.createdByUserId !== c.row.createdByUserId
      ) {
        throw Errors.conflict(
          'contract_invalid_transition',
          'The contract changed; reload and try again',
        );
      }
      if (
        !EDITABLE_STATUSES.includes(lockedContract.status as (typeof EDITABLE_STATUSES)[number])
      ) {
        throw Errors.conflict('contract_not_editable', 'This contract can no longer be edited');
      }
      const current = this.open(
        await this.row(ctx.organizationId, c.row.id, tx),
        ctx.organizationId,
        c.row.id,
      );
      const personal = { ...current.personal };
      const sensitive = { ...current.sensitive };
      for (const field of fields) {
        const group = CONTRACT_PARTY_FIELD_REGISTRY[field].group;
        if (group === 'personal') personal[field] = input[field] ?? null;
        else sensitive[field] = input[field] ?? null;
      }
      const personalData = CONTRACT_PARTY_PERSONAL_FIELDS.some((field) => personal[field])
        ? this.box.seal(personal, this.aad(ctx.organizationId, c.row.id, 'personal'))
        : null;
      const sensitiveData = CONTRACT_PARTY_SENSITIVE_FIELDS.some((field) => sensitive[field])
        ? this.box.seal(sensitive, this.aad(ctx.organizationId, c.row.id, 'sensitive'))
        : null;
      await tx
        .insert(contractPartyDetails)
        .values({
          organizationId: ctx.organizationId,
          contractId: c.row.id,
          personalData,
          sensitiveData,
          updatedByUserId: ctx.user.id,
        })
        .onConflictDoUpdate({
          target: [contractPartyDetails.organizationId, contractPartyDetails.contractId],
          set: {
            personalData,
            sensitiveData,
            updatedByUserId: ctx.user.id,
            updatedAt: new Date(),
          },
        });
      await this.audit.fromCtx(
        ctx,
        'contract.party_details_updated',
        { type: 'contract', id: c.row.id },
        { number: c.row.number, fields },
        tx,
      );
    });
    return this.get(ctx, c);
  }

  /** Sensitive fields are returned only after record-scoped permission checking and auditing. */
  async reveal(ctx: TenantContext, c: LoadedContract) {
    this.requireSensitiveAccess(ctx, c);
    const { sensitive } = await this.details(ctx.organizationId, c.row.id);
    await this.audit.fromCtx(
      ctx,
      'contract.party_details_revealed',
      { type: 'contract', id: c.row.id },
      {
        number: c.row.number,
        fields: CONTRACT_PARTY_SENSITIVE_FIELDS.filter((field) => sensitive[field]),
      },
    );
    return { sensitive };
  }

  async status(ctx: TenantContext, c: LoadedContract) {
    await this.requireVisible(ctx, c);
    const { personal, sensitive } = await this.details(ctx.organizationId, c.row.id);
    const missingPersonalFields = CONTRACT_PARTY_PERSONAL_FIELDS.filter(
      (field) => !personal[field],
    );
    const missingSensitiveFields = CONTRACT_PARTY_SENSITIVE_FIELDS.filter(
      (field) => !sensitive[field],
    );
    return {
      personal: {
        complete: missingPersonalFields.length === 0,
        populated: CONTRACT_PARTY_PERSONAL_FIELDS.length - missingPersonalFields.length,
        total: CONTRACT_PARTY_PERSONAL_FIELDS.length,
        missingFields: missingPersonalFields,
      },
      sensitive: {
        complete: missingSensitiveFields.length === 0,
        populated: CONTRACT_PARTY_SENSITIVE_FIELDS.length - missingSensitiveFields.length,
        total: CONTRACT_PARTY_SENSITIVE_FIELDS.length,
        missingFields: missingSensitiveFields,
      },
    };
  }

  /** Personal values only: sensitive identity and financial fields never enter contract PDFs. */
  async forDocument(organizationId: string, contractId: string) {
    return (await this.details(organizationId, contractId)).personal;
  }

  private mask(field: ContractPartyField, value: string) {
    if (field.toLowerCase().includes('email')) {
      const [local, domain] = value.split('@');
      return local && domain ? `${local.slice(0, 1)}•••@${domain}` : '••••';
    }
    const visible = value.slice(-4);
    return `${'•'.repeat(Math.max(4, value.length - visible.length))}${visible}`;
  }
}
