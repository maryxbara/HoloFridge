/**
 * User Profile Screen
 * View other users' profiles, recipes, and follow them
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { spacing, layout, textStyles } from '@/theme';
import { useSocialStore, User, SharedRecipe } from '@/store/useSocialStore';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { useAuthStore } from '@/store/useAuthStore';
import { apiClient } from '@/services/api';

interface RouteParams {
  userId?: string;
  username?: string;
}

export const UserProfileScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
  const { user: currentUser } = useAuthStore();

  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  const { userId, username } = (route.params as RouteParams) || {};
  const {
    followUser,
    unfollowUser,
    getUserSharedRecipes,
    getUserFavorites,
    searchUsers,
  } = useSocialStore();

  const [profile, setProfile] = useState<User | null>(null);
  const [sharedRecipes, setSharedRecipes] = useState<SharedRecipe[]>([]);
  const [favoriteRecipes, setFavoriteRecipes] = useState<SharedRecipe[]>([]);
  const [activeTab, setActiveTab] = useState<'shared' | 'favorites'>('shared');
  const [isLoading, setIsLoading] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [isFollowingUser, setIsFollowingUser] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadProfile();
  }, [userId, username]);

  const loadProfile = async () => {
    try {
      setIsLoading(true);
      
      // Find user by username or use userId
      let targetUserId = userId;
      if (!targetUserId && username) {
        const users = await searchUsers(username);
        const foundUser = users.find(u => u.username === username);
        if (foundUser) {
          targetUserId = foundUser.id;
        } else {
          setIsLoading(false);
          return;
        }
      }

      if (!targetUserId) {
        setIsLoading(false);
        return;
      }

      // Fetch profile
      const { session } = useAuthStore.getState();
      const response = await apiClient.get<any>(
        `/api/users/profile/public?userId=${targetUserId}`,
        session?.access_token
      );

      if (response.success && response.data) {
        setProfile(response.data);
        setIsFollowing(response.data.isFollowing || false);

        // Load recipes
        const [shared, favorites] = await Promise.all([
          getUserSharedRecipes(targetUserId),
          getUserFavorites(targetUserId),
        ]);
        setSharedRecipes(shared);
        setFavoriteRecipes(favorites);
      }
    } catch (error) {
      console.error('Failed to load profile:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadProfile();
    setRefreshing(false);
  };

  const handleFollowToggle = async () => {
    if (!profile) return;

    const wasFollowing = isFollowing;
    setIsFollowing(!wasFollowing);
    setIsFollowingUser(true);

    try {
      if (wasFollowing) {
        await unfollowUser(profile.id);
      } else {
        await followUser(profile.id);
      }
      // Update followers count
      if (profile) {
        setProfile({
          ...profile,
          followersCount: (profile.followersCount || 0) + (wasFollowing ? -1 : 1),
          isFollowing: !wasFollowing,
        });
      }
    } catch (error) {
      console.error('Failed to toggle follow:', error);
      setIsFollowing(wasFollowing); // Revert on error
    } finally {
      setIsFollowingUser(false);
    }
  };

  const isOwnProfile = profile?.id === currentUser?.id;

  if (isLoading) {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.deepTurquoise} />
            <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
              {t('social.loadingProfile')}
            </Text>
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  if (!profile) {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>
          <Card style={styles.emptyCard} padding={spacing['3xl']}>
            <Text style={styles.emptyEmoji}>👤</Text>
            <Text style={[styles.emptyText, { color: colors.text }]}>
              {t('social.userNotFound')}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary, marginTop: spacing.base }]}>
              {t('social.userNotFoundDescription')}
            </Text>
            <View style={styles.emptyActions}>
              <Button
                title={t('common.retry')}
                onPress={() => {
                  loadProfile();
                }}
                variant="primary"
                style={{ flex: 1 }}
              />
              <Button
                title={t('common.back')}
                onPress={() => navigation.goBack()}
                variant="secondary"
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  const displayedRecipes = activeTab === 'shared' ? sharedRecipes : favoriteRecipes;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          bounces={Platform.OS === 'ios'}
          overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled={true}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          {...scrollProps}
        >
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backButton}
            >
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Profile Card */}
          <Card style={styles.profileCard} padding={spacing.lg}>
            <View style={styles.profileHeader}>
              {profile.avatar_url ? (
                <Image
                  source={{ uri: profile.avatar_url }}
                  style={styles.avatar}
                />
              ) : (
                <View style={[styles.avatarPlaceholder, { backgroundColor: accentSurface }]}>
                  <Text style={styles.avatarText}>
                    {profile.full_name?.[0]?.toUpperCase() || profile.username?.[0]?.toUpperCase() || 'U'}
                  </Text>
                </View>
              )}
              <View style={styles.profileInfo}>
                <Text style={[styles.profileName, { color: colors.text }]}>
                  {profile.full_name || profile.username || t('common.anonymous')}
                </Text>
                {profile.username && (
                  <Text style={[styles.profileHandle, { color: colors.textSecondary }]}>
                    @{profile.username}
                  </Text>
                )}
                {profile.bio && (
                  <Text style={[styles.profileBio, { color: colors.textSecondary }]}>
                    {profile.bio}
                  </Text>
                )}
              </View>
            </View>

            {/* Stats */}
            <View style={styles.statsContainer}>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {sharedRecipes.length}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  {t('social.sharedRecipes')}
                </Text>
              </View>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {profile.followersCount || 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  {t('social.followers')}
                </Text>
              </View>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {profile.followingCount || 0}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  {t('social.following')}
                </Text>
              </View>
            </View>

            {/* Action Buttons */}
            {!isOwnProfile && (
              <View style={styles.actionButtons}>
                <Button
                  title={isFollowing ? t('social.unfollow') : t('social.follow')}
                  onPress={handleFollowToggle}
                  variant={isFollowing ? 'secondary' : 'primary'}
                  size="large"
                  style={styles.followButton}
                  disabled={isFollowingUser}
                />
                <TouchableOpacity
                  style={[styles.messageButton, { backgroundColor: colors.deepTurquoise }]}
                  onPress={() => {
                    (navigation as any).navigate('Messages', { userId: profile.id, username: profile.username });
                  }}
                >
                  <Ionicons name="chatbubble-outline" size={20} color="#FFFFFF" />
                  <Text style={styles.messageButtonText}>{t('social.messages.title')}</Text>
                </TouchableOpacity>
              </View>
            )}
          </Card>

          {/* Tabs */}
          <View style={styles.tabsContainer}>
            <TouchableOpacity
              style={[
                styles.tab,
                activeTab === 'shared' && { borderBottomColor: colors.deepTurquoise },
              ]}
              onPress={() => setActiveTab('shared')}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: activeTab === 'shared' ? colors.deepTurquoise : colors.textSecondary },
                ]}
              >
                {t('social.sharedRecipes')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.tab,
                activeTab === 'favorites' && { borderBottomColor: colors.deepTurquoise },
              ]}
              onPress={() => setActiveTab('favorites')}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: activeTab === 'favorites' ? colors.deepTurquoise : colors.textSecondary },
                ]}
              >
                {t('social.favoriteRecipes')}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Recipes List */}
          <View style={styles.recipesList}>
            {displayedRecipes.length === 0 ? (
              <Card style={styles.emptyCard} padding={spacing.lg}>
                <Text style={styles.emptyEmoji}>🍳</Text>
                <Text style={[styles.emptyText, { color: colors.text }]}>
                  {activeTab === 'shared' ? t('social.noRecipes') : t('recipesScreen.favoritesEmptyTitle')}
                </Text>
              </Card>
            ) : (
              displayedRecipes.map((recipe) => (
                <Card key={recipe.id} style={styles.recipeCard} padding={spacing.lg}>
                  {recipe.image_url ? (
                    <Image
                      source={{ uri: recipe.image_url }}
                      style={styles.recipeImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <Image
                      source={getHoloChefImage(recipe.id)}
                      style={styles.recipeImage}
                      resizeMode="cover"
                    />
                  )}
                  <Text style={[styles.recipeTitle, { color: colors.text }]}>
                    {recipe.title || t('social.untitledRecipe')}
                  </Text>
                  {recipe.description && (
                    <Text
                      style={[styles.recipeDescription, { color: colors.textSecondary }]}
                      numberOfLines={2}
                    >
                      {recipe.description}
                    </Text>
                  )}
                </Card>
              ))
            )}
          </View>
        </ScrollView>

        <ScrollArrows {...arrowProps} />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing['4xl'],
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    ...textStyles.body,
    marginTop: spacing.base,
  },
  emptyActions: {
    flexDirection: 'row',
    width: '100%',
    marginTop: spacing.lg,
    gap: spacing.base,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  backButton: {
    padding: spacing.sm,
  },
  profileCard: {
    borderRadius: 24,
    marginBottom: spacing['2xl'],
  },
  profileHeader: {
    flexDirection: 'row',
    marginBottom: spacing['2xl'],
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    marginRight: spacing.lg,
  },
  avatarPlaceholder: {
    width: 80,
    height: 80,
    borderRadius: 40,
    marginRight: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 32,
    fontWeight: '600',
    color: '#32C0B5',
  },
  profileInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  profileName: {
    ...textStyles.h2,
    marginBottom: spacing.xs,
  },
  profileHandle: {
    ...textStyles.body,
    marginBottom: spacing.sm,
  },
  profileBio: {
    ...textStyles.body,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: spacing['2xl'],
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
    marginBottom: spacing['2xl'],
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    ...textStyles.h2,
    marginBottom: spacing.xs,
  },
  statLabel: {
    ...textStyles.caption,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: spacing.base,
    width: '100%',
  },
  actionButton: {
    flex: 1,
  },
  followButton: {
    flex: 1,
  },
  messageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: 16,
    gap: spacing.xs,
  },
  messageButtonText: {
    ...textStyles.body,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  tabsContainer: {
    flexDirection: 'row',
    marginBottom: spacing.lg,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.base,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    alignItems: 'center',
  },
  tabText: {
    ...textStyles.bodyLarge,
    fontWeight: '600',
  },
  recipesList: {
    gap: spacing.lg,
  } as any,
  recipeCard: {
    borderRadius: 24,
  },
  recipeImage: {
    width: '100%',
    height: 180,
    borderRadius: 16,
    marginBottom: spacing.base,
  },
  recipeImagePlaceholder: {
    width: '100%',
    height: 180,
    borderRadius: 16,
    marginBottom: spacing.base,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeTitle: {
    ...textStyles.h3,
    marginBottom: spacing.xs,
  },
  recipeDescription: {
    ...textStyles.body,
  },
  emptyCard: {
    alignItems: 'center',
    borderRadius: 24,
    paddingVertical: spacing['3xl'],
  },
  emptyEmoji: {
    fontSize: 48,
    marginBottom: spacing.base,
  },
  emptyText: {
    ...textStyles.body,
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySubtitle: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
  },
});

