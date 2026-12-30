"""A stopped shard kept whole under another name: its volumes and its run directory are renamed, never copied.

The name it leaves is free for the chain that takes its place. The run directory moves last, so a run that stopped
finds it where it was and moves what is left. Files already kept under the new name are never replaced.
"""
from pathlib import Path
import subprocess

import deploy
import shard

SUFFIX = "-kept"


def kept_directory(directory):
    return directory.with_name(f"{directory.name}{SUFFIX}")


def identity(directory):
    """The shard as it was named before any move, whole or stopped halfway."""
    named = shard.run_identity(directory)
    return {**named, "project": named["project"].removesuffix(SUFFIX)}


def keep(directory):
    project = identity(directory)["project"]
    rename(directory, project, kept_directory(directory), f"{project}{SUFFIX}")


def put_back(directory):
    kept = kept_directory(directory)
    project = identity(kept)["project"]
    rename(kept, f"{project}{SUFFIX}", directory, project)


def delete(directory):
    project = identity(directory)["project"]
    for volume in volumes(f"{project}{SUFFIX}"):
        docker("volume", "rm", volume)
    as_root("rm", "-rf", str(kept_directory(directory)))


def rename(directory, project, new_directory, new_project):
    if new_directory.exists():
        raise deploy.DeploymentRefused(f"{new_directory} already holds a shard; nothing was moved")
    for volume in volumes(project):
        move_volume(volume, project, new_project)
    values = shard.read_private_environment(directory / ".env")
    shard.write_private_environment(directory / ".env", {**values, "SHARD_NAME": new_project})
    directory.rename(new_directory)


def move_volume(volume, project, new_project):
    name = volume.removeprefix(f"{project}_")
    moved = f"{new_project}_{name}"
    docker("volume", "create", "--label", f"com.docker.compose.project={new_project}",
           "--label", f"com.docker.compose.volume={name}", moved)
    source, target = files_of(volume), files_of(moved)
    if exists(source):
        if exists(target):
            as_root("rmdir", target)
        as_root("mv", "-T", source, target)
    move_set_aside(source, target)
    docker("volume", "rm", volume)


def move_set_aside(source, target):
    """A repair leaves the files it replaced beside the volume's own, and removing a volume deletes its whole folder."""
    as_root("find", str(Path(source).parent), "-mindepth", "1", "-maxdepth", "1", "-name", f"{Path(source).name}.set-aside-*",
            "-exec", "mv", "-t", str(Path(target).parent), "{}", "+")


def volumes(project):
    return docker("volume", "ls", "--quiet", "--filter", f"label=com.docker.compose.project={project}").split()


def files_of(volume):
    return docker("volume", "inspect", "--format", "{{.Mountpoint}}", volume).strip()


def docker(*arguments):
    return subprocess.check_output([*shard.DOCKER, *arguments], text=True)


def exists(path):
    return subprocess.run(["sudo", "-n", "test", "-e", path]).returncode == 0


def as_root(*command):
    subprocess.run(["sudo", "-n", *command], check=True)
