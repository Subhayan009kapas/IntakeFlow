"""add client is_active

Revision ID: f3a91c2e7b10
Revises: c7de52d6ab23
Create Date: 2026-11-29 02:25:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f3a91c2e7b10"
down_revision: Union[str, Sequence[str], None] = "c7de52d6ab23"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "clients",
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("clients", "is_active")
