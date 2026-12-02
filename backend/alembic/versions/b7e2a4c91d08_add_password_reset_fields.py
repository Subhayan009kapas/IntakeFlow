"""add password reset fields

Revision ID: b7e2a4c91d08
Revises: f3a91c2e7b10
Create Date: 2026-11-30 00:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7e2a4c91d08"
down_revision: Union[str, Sequence[str], None] = "f3a91c2e7b10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("reset_token_hash", sa.String(length=64), nullable=True))
    op.add_column("users", sa.Column("reset_expires_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "reset_expires_at")
    op.drop_column("users", "reset_token_hash")
