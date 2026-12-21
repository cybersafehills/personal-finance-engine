import {fireEvent,render,screen,waitFor} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {ProfileEditor} from '@/app/(app)/profile';
import {DEFAULT_AVATAR,type Profile} from '@/features/profile/model';
const mockSaveRegion=jest.fn(),mockSave=jest.fn(),mockPick=jest.fn(),mockRefresh=jest.fn();
jest.mock('expo-router',()=>jest.requireActual('@/test/router-mock'));
jest.mock('@/features/profile/service',()=>({saveProfile:(...a:unknown[])=>mockSave(...a)}));
jest.mock('@/features/profile/region',()=>({saveRegion:(...a:unknown[])=>mockSaveRegion(...a)}));
jest.mock('@/features/profile/photo-picker',()=>({pickProfilePhoto:()=>mockPick()}));
const mockSignOut=jest.fn();
jest.mock('@/features/auth/SessionProvider',()=>({useSessionUserId:()=>'own-user',useSession:()=>({signOut:mockSignOut,session:{user:{id:'own-user',email:'test@example.com'}}})}));
const openPicker=()=>fireEvent.press(screen.getByRole('button',{name:'Change avatar'}));
const profile:Profile={id:'own-user',firstName:'Yves',lastName:'Niyoyo',name:'Yves Niyoyo',email:'test@example.com',country:'RW',currency:'RWF',timezone:'Africa/Kigali',locale:'en',avatar:DEFAULT_AVATAR,photoUrl:null};
beforeEach(()=>{jest.clearAllMocks();mockSave.mockResolvedValue(DEFAULT_AVATAR);mockSaveRegion.mockResolvedValue({ok:true});mockRefresh.mockResolvedValue(undefined);});
it('previews a sticker and name locally, saving only on an explicit tap',async()=>{
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await openPicker();
 await fireEvent.press(screen.getByRole('radio',{name:'Sticker'}));
 await fireEvent.press(screen.getByRole('button',{name:'Classic'}));
 await fireEvent.press(screen.getByRole('button',{name:'Leaf sticker'}));
 await fireEvent.changeText(screen.getByLabelText('First name'),'Dolton');
 expect(mockSave).not.toHaveBeenCalled();
 await fireEvent.press(screen.getByRole('button',{name:'Save profile'}));
 await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('own-user','Dolton','Niyoyo',{...DEFAULT_AVATAR,kind:'sticker',sticker:'leaf'},null));
 expect(mockRefresh).toHaveBeenCalled();expect(await screen.findByText(/Profile saved/)).toBeTruthy();
});
it('cancelled photo selection does not save and failed saves stay editable',async()=>{
 mockPick.mockResolvedValue(null);mockSave.mockRejectedValue(new Error('Could not save your profile. Please try again.'));
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await openPicker();
 await fireEvent.press(screen.getByRole('radio',{name:'Photo'}));await fireEvent.press(screen.getByRole('button',{name:'Choose a photo'}));
 expect(mockSave).not.toHaveBeenCalled();
 await fireEvent.press(screen.getByRole('button',{name:'Save profile'}));
 expect(await screen.findByText('Could not save your profile. Please try again.')).toBeTruthy();
 expect(screen.getByLabelText('First name').props.value).toBe('Yves');
});
it('offers people stickers by category and skin tone, and saves the pick',async()=>{
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await openPicker();
 await fireEvent.press(screen.getByRole('radio',{name:'Sticker'}));
 await fireEvent.press(screen.getByRole('button',{name:'At work'}));
 await fireEvent.press(screen.getByRole('button',{name:'Dark skin tone'}));
 await fireEvent.press(screen.getByRole('button',{name:/Woman farmer, dark skin tone sticker/}));
 await fireEvent.press(screen.getByRole('button',{name:'Save profile'}));
 await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('own-user','Yves','Niyoyo',{...DEFAULT_AVATAR,kind:'sticker',sticker:'woman-farmer-t5'},null));
});
it('marks an explicit initials choice so no sticker is assigned over it',async()=>{
 await render(<ProfileEditor profile={{...profile,avatar:{...DEFAULT_AVATAR,kind:'sticker',sticker:'cat'}}} refresh={mockRefresh}/>);
 await openPicker();
 await fireEvent.press(screen.getByRole('radio',{name:'Initials'}));
 await fireEvent.press(screen.getByRole('button',{name:'Save profile'}));
 await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('own-user','Yves','Niyoyo',{...DEFAULT_AVATAR,chosen:true},null));
});
it('has a Sign out row with a confirmation',async()=>{
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await fireEvent.press(screen.getByRole('button',{name:'Sign out'}));
 expect(await screen.findByText('Sign out?')).toBeTruthy();
});

it('shows only the chosen kind of avatar controls',async()=>{
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await openPicker();
 expect(screen.getByRole('button',{name:'mint background'})).toBeTruthy();
 expect(screen.queryByTestId('sticker-pages')).toBeNull();
 await fireEvent.press(screen.getByRole('radio',{name:'Sticker'}));
 expect(screen.getByTestId('sticker-pages')).toBeTruthy();
 await fireEvent.press(screen.getByRole('radio',{name:'Photo'}));
 expect(screen.queryByTestId('sticker-pages')).toBeNull();
 expect(screen.queryByRole('button',{name:'mint background'})).toBeNull();
 expect(screen.getByRole('button',{name:'Choose a photo'})).toBeTruthy();
});
it('pins Save only while there is something to save',async()=>{
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 expect(screen.queryByRole('button',{name:'Save profile'})).toBeNull();
 await fireEvent.changeText(screen.getByLabelText('First name'),'Dolton');
 await fireEvent.press(screen.getByRole('button',{name:'Save profile'}));
 expect(await screen.findByText(/Profile saved/)).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Save profile'})).toBeNull();
 await fireEvent.changeText(screen.getByLabelText('First name'),'Yves');
 expect(screen.getByRole('button',{name:'Save profile'})).toBeTruthy();
 expect(screen.queryByText(/Profile saved/)).toBeNull();
});
it('offers Save for a newly chosen photo',async()=>{
 mockPick.mockResolvedValue({uri:'file:///new.jpg',base64:'abcd'});
 const path='own-user/old.jpg',avatar={...DEFAULT_AVATAR,kind:'photo' as const,path};
 await render(<ProfileEditor profile={{...profile,avatar,photoUrl:'https://x/old.jpg'}} refresh={mockRefresh}/>);
 await openPicker();
 await fireEvent.press(screen.getByRole('button',{name:'Choose another photo'}));
 await fireEvent.press(await screen.findByRole('button',{name:'Save profile'}));
 await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('own-user','Yves','Niyoyo',{...avatar,path:null},'abcd'));
});
it('keeps the chosen sticker when the skin tone changes or another kind is looked at',async()=>{
 await render(<ProfileEditor profile={{...profile,avatar:{...DEFAULT_AVATAR,kind:'sticker',sticker:'woman-farmer'}}} refresh={mockRefresh}/>);
 await openPicker();
 await fireEvent.press(screen.getByRole('button',{name:'Dark skin tone'}));
 expect(screen.getByRole('button',{name:'Woman farmer, dark skin tone sticker'})).toBeSelected();
 expect(screen.getByLabelText('Avatar preview: Woman farmer, dark skin tone')).toBeTruthy();
 await fireEvent.press(screen.getByRole('radio',{name:'Initials'}));
 await fireEvent.press(screen.getByRole('radio',{name:'Sticker'}));
 await fireEvent.press(screen.getByRole('button',{name:'Save profile'}));
 await waitFor(()=>expect(mockSave).toHaveBeenCalledWith('own-user','Yves','Niyoyo',{...DEFAULT_AVATAR,kind:'sticker',sticker:'woman-farmer-t5'},null));
});
it('lays stickers out in full rows and pages through a long category',async()=>{
 await render(<ProfileEditor profile={{...profile,avatar:{...DEFAULT_AVATAR,kind:'sticker',sticker:'woman-singer'}}} refresh={mockRefresh}/>);
 await openPicker();
 // Opens on the page holding the chosen sticker, the last one.
 const pages=Number(String(screen.getByText(/^\d+ of \d+$/).props.children).split(' of ')[1]);
 expect(screen.getByText(`${pages} of ${pages}`)).toBeTruthy();
 expect(screen.getByRole('button',{name:'Woman singer sticker'})).toBeSelected();
 expect(screen.getByRole('button',{name:'More stickers'})).toBeDisabled();
 await fireEvent.press(screen.getByRole('button',{name:'Previous stickers'}));
 expect(screen.getByText(`${pages-1} of ${pages}`)).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Woman singer sticker'})).toBeNull();
 const rows=screen.getAllByTestId('sticker-row');
 expect(rows.length).toBe(2);
 const sizes=new Set(screen.getAllByRole('button',{name:/ sticker$/}).map(cell=>{const {width,height}=StyleSheet.flatten(cell.props.style);return `${width}x${height}`;}));
 expect(sizes.size).toBe(1);
});

it('refits the grid to the measured width: five 44pt columns on a 320pt phone',async()=>{
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await openPicker();
 await fireEvent.press(screen.getByRole('radio',{name:'Sticker'}));
 await fireEvent(screen.getByTestId('picker-width'),'layout',{nativeEvent:{layout:{x:0,y:0,width:252,height:400}}});
 expect(screen.getAllByTestId('sticker-row')[0].children).toHaveLength(5);
 expect(StyleSheet.flatten(screen.getByRole('button',{name:'Woman sticker'}).props.style)).toMatchObject({width:44,height:44});
 expect(StyleSheet.flatten(screen.getByRole('button',{name:'Dark skin tone'}).props.style)).toMatchObject({width:44,height:44});
});
it('opens regional preferences inside the app, not the browser',async()=>{
 const {router}=jest.requireMock('expo-router');
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await fireEvent.press(screen.getByRole('link',{name:'Regional preferences'}));
 expect(router.push).toHaveBeenCalledWith('/regional-preferences');
});

it('keeps the choices folded away until asked for, and shows one style row at a time',async()=>{
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 expect(screen.queryByRole('radio',{name:'Sticker'})).toBeNull();
 await openPicker();
 await fireEvent.press(screen.getByRole('radio',{name:'Sticker'}));
 expect(screen.getByRole('button',{name:'Dark skin tone'})).toBeTruthy();
 expect(screen.queryByRole('button',{name:'mint background'})).toBeNull();
 await fireEvent.press(screen.getByRole('button',{name:'Background'}));
 expect(screen.getByRole('button',{name:'mint background'})).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Dark skin tone'})).toBeNull();
});

it('switches the language from the profile, saving it to the account',async()=>{
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await fireEvent.changeText(screen.getByLabelText('First name'),'Dolton');
 await fireEvent.press(screen.getByRole('radio',{name:'Français'}));
 expect(mockSaveRegion).toHaveBeenCalledWith('own-user',expect.objectContaining({locale:'fr',currency:'RWF'}),expect.objectContaining({locale:'en'}));
 await waitFor(()=>expect(screen.getByRole('radio',{name:'Français'})).toBeSelected());
 expect(screen.getByLabelText('Prénom').props.value).toBe('Dolton');
 expect(mockSave).not.toHaveBeenCalled();
});

it('stays in the old language and says so when the account could not be saved',async()=>{
 mockSaveRegion.mockResolvedValue({ok:false,message:'Could not save that.'});
 await render(<ProfileEditor profile={profile} refresh={mockRefresh}/>);
 await fireEvent.press(screen.getByRole('radio',{name:'Français'}));
 expect(await screen.findByText('Could not save that.')).toBeTruthy();
 expect(screen.getByRole('radio',{name:'English'})).toBeSelected();
 expect(mockRefresh).not.toHaveBeenCalled();
});
