from sqlalchemy import create_engine, Column, String, Integer, Float, DateTime, Boolean, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import os

# Database location
DB_PATH = os.path.expanduser("~/Music/Cadence/cadence.db")
os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)

engine = create_engine(f"sqlite:///{DB_PATH}", echo=False)
SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()


class Track(Base):
    __tablename__ = "tracks"

    id = Column(Integer, primary_key=True, autoincrement=True)
    rekordbox_id = Column(String, unique=True, nullable=True)

    # File info
    file_path = Column(String, unique=True, nullable=False)
    file_size = Column(Integer, nullable=True)
    file_format = Column(String, nullable=True)   # MP3, WAV, AIFF, FLAC
    bitrate = Column(Integer, nullable=True)       # kbps
    sample_rate = Column(Integer, nullable=True)

    # Core metadata
    title = Column(String, nullable=True)
    artist = Column(String, nullable=True)
    album = Column(String, nullable=True)
    genre = Column(String, nullable=True)
    label = Column(String, nullable=True)
    year = Column(Integer, nullable=True)
    comment = Column(Text, nullable=True)
    grouping = Column(String, nullable=True)
    remixer = Column(String, nullable=True)

    # DJ metadata
    bpm = Column(Float, nullable=True)
    key = Column(String, nullable=True)            # Camelot notation e.g. "8A"
    key_raw = Column(String, nullable=True)        # Raw key e.g. "Cm"
    rating = Column(Integer, default=0)            # 0-5 stars
    color = Column(String, nullable=True)          # color label
    play_count = Column(Integer, default=0)
    date_added = Column(String, nullable=True)

    # Analysis status
    analyzed = Column(Boolean, default=False)
    waveform_path = Column(String, nullable=True)
    duration = Column(Float, nullable=True)        # seconds

    # Quality
    quality_grade = Column(String, nullable=True)  # green/yellow/orange/red/grey

    # AI genre (Deep Analysis)
    ai_genre = Column(String, nullable=True)
    ai_genre_confidence = Column(Float, nullable=True)
    ai_genre_secondary = Column(String, nullable=True)

    # Source library ("rekordbox" | "serato" | "manual")
    source = Column(String, default="rekordbox", nullable=True)

    # Timestamps
    created_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)


class Playlist(Base):
    __tablename__ = "playlists"

    id = Column(Integer, primary_key=True, autoincrement=True)
    rekordbox_id = Column(String, nullable=True)
    name = Column(String, nullable=False)
    parent_id = Column(Integer, nullable=True)     # for nested folders
    is_folder = Column(Boolean, default=False)
    sort_order = Column(Integer, default=0)


class PlaylistTrack(Base):
    __tablename__ = "playlist_tracks"

    id = Column(Integer, primary_key=True, autoincrement=True)
    playlist_id = Column(Integer, nullable=False)
    track_id = Column(Integer, nullable=False)
    sort_order = Column(Integer, default=0)


class HotCue(Base):
    __tablename__ = "hot_cues"

    id = Column(Integer, primary_key=True, autoincrement=True)
    track_id = Column(Integer, nullable=False)
    number = Column(Integer, nullable=False)       # 0-7
    position = Column(Float, nullable=False)       # seconds
    name = Column(String, nullable=True)
    color_r = Column(Integer, nullable=True)
    color_g = Column(Integer, nullable=True)
    color_b = Column(Integer, nullable=True)


class BeatGrid(Base):
    __tablename__ = "beatgrids"

    id = Column(Integer, primary_key=True, autoincrement=True)
    track_id = Column(Integer, nullable=False)
    bpm = Column(Float, nullable=False)
    start_position = Column(Float, nullable=False) # seconds — first beat
    locked = Column(Boolean, default=False)


def init_db():
    Base.metadata.create_all(engine)
    # Migration: add 'source' column if it doesn't exist yet (safe on existing DBs)
    import sqlite3
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute("PRAGMA table_info(tracks)")
    cols = [row[1] for row in cur.fetchall()]
    if "source" not in cols:
        cur.execute("ALTER TABLE tracks ADD COLUMN source TEXT DEFAULT 'rekordbox'")
        conn.commit()
        print("Migration: added 'source' column to tracks")
    conn.close()
    print(f"Database initialized at {DB_PATH}")


if __name__ == "__main__":
    init_db()
